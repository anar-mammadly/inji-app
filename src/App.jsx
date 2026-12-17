import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Navbar from './components/Navbar'
import Jar, { pearlBackground } from './components/Jar'
import Stats from './components/Stats'
import PomodoroTimer from './components/PomodoroTimer'
import KanbanBoard from './components/KanbanBoard'
import BoardSwitcher from './components/BoardSwitcher'
import GuestImportPrompt from './components/GuestImportPrompt'
import RunSummary from './components/RunSummary'
import PullToRefreshIndicator from './components/PullToRefreshIndicator'
import { PearlIcon } from './companion/CompanionCharacter'
import { useCompanionPrefs } from './companion/useCompanionPrefs'
import { usePullToRefresh } from './hooks/usePullToRefresh'
import { usePersistedState } from './hooks/usePersistedState'
import { useTaskStore } from './hooks/useTaskStore'
import { usePomodoroStore } from './hooks/usePomodoroStore'
import { plannedSeconds, remainingSeconds } from './lib/focusRun'
import { usePomodoroTicker } from './hooks/usePomodoroTicker'
import { useAwayDetection } from './hooks/useAwayDetection'
import { useTimerChrome } from './hooks/useTimerChrome'
import { useHabitStore } from './hooks/useHabitStore'
import { useLearningStore } from './hooks/useLearningStore'
import { useCalendarStore } from './hooks/useCalendarStore'
import { useNotesStore } from './hooks/useNotesStore'
import { usePlanStore } from './hooks/usePlanStore'
import { useDisciplineStore } from './hooks/useDisciplineStore'
import { loadCoachMessages, markCoachMessagesSeen } from './lib/coachApi'
import { canUseNotifications, useReminders } from './hooks/useReminders'
import { useProfile } from './hooks/useProfile'
import { useAuth } from './contexts/AuthContext'
import { beadColors, colors } from './utils/colors'
import { formatBakuDay } from './utils/bakuDate'
import { useBakuClock } from './hooks/useBakuClock'
import { scheduleDropSound, playBeadBreakSound } from './utils/sound'
import { authErrorMessage } from './utils/authErrors'
import { useTranslation } from './i18n/LanguageContext'

// Only the Board is needed to draw the first screen; every other page, the
// sign-in dialogs and the companion load when they are first opened.
const TodayPage = lazy(() => import('./components/TodayPage'))
const TaskDetailsModal = lazy(() => import('./components/coach/TaskDetailsModal'))
const StatsPage = lazy(() => import('./components/StatsPage'))
const HabitsPage = lazy(() => import('./components/HabitsPage'))
const LearningPage = lazy(() => import('./components/LearningPage'))
const CalendarPage = lazy(() => import('./components/CalendarPage'))
const NotesPage = lazy(() => import('./components/NotesPage'))
const PlanPage = lazy(() => import('./components/PlanPage'))
const ProfilePage = lazy(() => import('./components/ProfilePage'))
const AuthModal = lazy(() => import('./components/AuthModal'))
const ResetPasswordModal = lazy(() => import('./components/ResetPasswordModal'))
const Companion = lazy(() => import('./companion/Companion'))
const CompanionIntro = lazy(() => import('./companion/CompanionIntro'))

// isolated so the clock's per-second tick doesn't re-render the whole app
function BakuToday() {
  const { lang } = useTranslation()
  const now = useBakuClock()
  return formatBakuDay(lang, now)
}

// Shown while a page's code is loading — but only if that takes long enough
// to notice, so a fast load doesn't flash a message.
function PageLoading() {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setVisible(true), 250)
    return () => clearTimeout(id)
  }, [])
  return (
    <div role="status" className="flex-1 flex items-center justify-center py-24 text-[14px] font-bold text-textMuted">
      {visible ? t('loading') : null}
    </div>
  )
}

const PAGES = ['today', 'board', 'plan', 'habits', 'calendar', 'learning', 'notes', 'stats', 'profile']

// A notification tap or the Home Screen icon opens a page through ?page=.
// Read once per page load (React may call state initialisers twice), then
// dropped from the address bar so a reload doesn't jump back there.
// ?open=<item key> (habit:…, learning:…, task:…, weekly) comes with it: the
// Today page then opens that item's log window.
let startPage = null
let startOpen = null
function initialPage() {
  if (startPage) return startPage
  startPage = 'today'
  try {
    const params = new URLSearchParams(window.location.search)
    const wanted = params.get('page')
    if (wanted && PAGES.includes(wanted)) startPage = wanted
    startOpen = params.get('open') || null
    if (wanted || startOpen) window.history.replaceState(null, '', window.location.pathname)
  } catch {
    // fall through
  }
  return startPage
}

export default function App() {
  const { user, loading, signOut, passwordRecovery, linkError, clearLinkError } = useAuth()
  const { t, lang } = useTranslation()
  // a failed email link (e.g. an expired reset link) opens the auth modal with the reason
  const [showAuth, setShowAuth] = useState(() => !!linkError)

  const userId = user?.id ?? 'guest'

  const [state, setState, sync] = usePersistedState(userId)

  const {
    tasks,
    boards,
    beadCount,
    weeklyCount,
    streakDays,
    dailyGoal,
    weeklyGoal,
    categoryCounts,
    completedTasks,
    addTask,
    moveTask,
    completeTask,
    deleteTask,
    clearDone,
    editTask,
    updateTask,
    resetJar,
    resetStats,
    setDailyGoal,
    setWeeklyGoal,
    resetWeeklyGoal,
    addBoard,
    deleteBoard,
  } = useTaskStore(state, setState)

  const timer = usePomodoroStore(state, setState)
  const { activeSession, pomodoroHistory, cancelSession } = timer

  const {
    habits,
    habitLog,
    addHabit,
    deleteHabit,
    updateHabit,
    logHabit,
    unlogHabit,
    addHabitOption,
    deleteHabitOption,
    weightLog,
    logWeight,
    removeWeight,
  } = useHabitStore(state, setState)

  const {
    learningGoals,
    journalEntries,
    addLearningGoal,
    updateProgress,
    deleteLearningGoal,
    updateLearningGoal,
    logLearning,
    setReminderInterval,
    markReminded,
    addJournalEntry,
    editJournalEntry,
    deleteJournalEntry,
  } = useLearningStore(state, setState)

  useReminders(learningGoals, markReminded)

  const { events, addEvent, editEvent, deleteEvent, toggleEventDone } = useCalendarStore(state, setState)

  const { notes, addNote, editNote, deleteNote } = useNotesStore(state, setState)

  const {
    planDays,
    planGoals,
    setDayTitle,
    addTodo,
    toggleTodo,
    editTodo,
    setTodoTime,
    deleteTodo,
    addGoal,
    updateGoalProgress,
    deleteGoal,
  } = usePlanStore(state, setState)

  const { discipline, setDiscipline } = useDisciplineStore(state, setState)

  // one profile for the whole app: the sidebar and the profile page share it
  const account = useProfile(userId)
  const { profile } = account

  const companion = useCompanionPrefs()

  // The timer is watched here, not in the timer card, so its reminders work
  // on every page. Each one is handed to the companion (if it is on screen)
  // and, when the tab is in the background and notifications were already
  // allowed, shown as a notification too.
  const [timerEvent, setTimerEvent] = useState(null)
  const onTimerEvent = useCallback(
    (type, { muted }) => {
      setTimerEvent({ type, at: Date.now() })
      const key = { focusDone: 'notifyFocusDone', overtime: 'notifyOvertime', breakDone: 'notifyBreakDone', runDone: 'notifyRunDone' }[type]
      if (!key || muted) return
      if (document.visibilityState !== 'hidden' || !canUseNotifications() || Notification.permission !== 'granted') return
      try {
        new Notification('inji', { body: t(key), tag: 'inji-timer' })
      } catch {
        // some browsers only allow notifications from a service worker
      }
    },
    [t],
  )
  const tickerPulse = usePomodoroTicker(state, timer, onTimerEvent)
  const pulseTicker = useCallback(() => tickerPulse.current(), [tickerPulse])
  useAwayDetection(timer.settings.autoAway, timer)
  useTimerChrome(activeSession)

  const handleRefresh = useCallback(async () => {
    await sync.flush() // don't reload over a save that hasn't gone out yet
    window.location.reload()
  }, [sync])
  const { pullY, refreshing } = usePullToRefresh(handleRefresh)

  const jarRef = useRef(null)
  const cardRefs = useRef({})
  const [flyingBeads, setFlyingBeads] = useState([])
  const [breakingBeads, setBreakingBeads] = useState([])
  const [page, setPage] = useState(initialPage)
  const [openRequest, setOpenRequest] = useState(() => (startOpen ? { key: startOpen, at: Date.now() } : null))
  const [detailsTaskId, setDetailsTaskId] = useState(null)
  const [coachLine, setCoachLine] = useState(null)
  const [coachRefresh, setCoachRefresh] = useState(0)

  // the service worker passes on pushes (so Sədəf can say them) and taps on
  // a notification while inji is already open
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (e) => {
      if (e.data?.type === 'inji-push') {
        setCoachLine({ id: Date.now(), text: e.data.body, mood: e.data.kind === 'nudge' ? 'dizzy' : 'cheer' })
        setCoachRefresh((n) => n + 1)
      } else if (e.data?.type === 'inji-open') {
        const params = new URL(e.data.url).searchParams
        const target = params.get('page')
        if (target) setPage(target)
        const key = params.get('open')
        if (key) {
          setPage('today')
          setOpenRequest({ key, at: Date.now() })
        }
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])

  // on opening the app: the coach's latest unread word, if it is recent
  useEffect(() => {
    if (!user) return
    let alive = true
    loadCoachMessages(1)
      .then(([latest]) => {
        if (!alive || !latest || latest.seen_at) return
        if (Date.now() - Date.parse(latest.created_at) > 6 * 3600_000) return
        setCoachLine({ id: latest.id, text: latest.body, mood: latest.kind === 'nudge' ? 'dizzy' : 'cheer' })
        markCoachMessagesSeen([latest.id]).catch(() => {})
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [user])

  // the server writes the coach's messages in the app's language
  useEffect(() => {
    if (user && sync.status === 'synced' && discipline.lang !== lang) setDiscipline({ lang })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, sync.status, lang, discipline.lang])

  // Someone who keeps the app in English but writes to Sədəf in Azerbaijani
  // (or the other way round) gets reminders in the language they write in,
  // until they pick one in the coach settings.
  useEffect(() => {
    function onCoachLang(e) {
      const spoken = e.detail
      if ((spoken === 'az' || spoken === 'en') && !discipline.coachLang && spoken !== lang) setDiscipline({ coachLang: spoken })
    }
    window.addEventListener('inji-coach-lang', onCoachLang)
    return () => window.removeEventListener('inji-coach-lang', onCoachLang)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discipline.coachLang, lang])
  const [activeBoardId, setActiveBoardId] = useState(boards[0]?.id)

  useEffect(() => {
    if (!boards.some((b) => b.id === activeBoardId)) {
      setActiveBoardId(boards[0]?.id)
    }
  }, [boards, activeBoardId])

  // the profile page only exists for a signed-in user
  useEffect(() => {
    if (!user && page === 'profile') setPage('today')
  }, [user, page])

  if (loading) return null

  // Signing out also removes this account's cached copy from the device, so
  // the next person at this browser can't read it. Anything not yet saved is
  // sent first; if that fails, the user decides whether to leave anyway.
  async function handleSignOut() {
    await sync.flush()
    if (sync.hasPending() && !window.confirm(t('signOutUnsynced'))) return
    sync.clearLocal()
    await signOut()
    setPage('today')
  }

  async function handleAccountDeleted() {
    sync.clearLocal()
    await signOut()
    setPage('today')
  }

  function handlePomodoroCancel() {
    const session = activeSession
    const hadProgress = session && session.mode === 'focus' && remainingSeconds(session) < plannedSeconds(session)
    if (hadProgress && jarRef.current) {
      const rect = jarRef.current.getBoundingClientRect()
      const burstId = `break-${Date.now()}`
      setBreakingBeads((beads) => [...beads, { id: burstId, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }])
      playBeadBreakSound()
    }
    cancelSession()
  }

  function handleBreakComplete(burstId) {
    setBreakingBeads((beads) => beads.filter((b) => b.id !== burstId))
  }

  function handleComplete(task) {
    const cardEl = cardRefs.current[task.id]
    const jarEl = jarRef.current
    const alreadyCounted = task.counted || completedTasks.some((c) => c.id === task.id)
    if (!cardEl || !jarEl || alreadyCounted) {
      completeTask(task.id)
      return
    }

    const cardRect = cardEl.getBoundingClientRect()
    const jarRect = jarEl.getBoundingClientRect()

    const beadId = `${task.id}-${Date.now()}`
    const startX = cardRect.left + cardRect.width / 2 - 8
    const startY = cardRect.top + cardRect.height / 2 - 8
    // fly to a point above the jar's opening first, then drop straight down
    // into it — reads as "the bead falls into the jar" rather than a flat glide
    const aboveX = jarRect.left + jarRect.width / 2 - 8
    const aboveY = jarRect.top + jarRect.height * 0.05 - 8
    const landY = jarRect.top + jarRect.height * 0.32 - 8

    setFlyingBeads((beads) => [
      ...beads,
      { id: beadId, startX, startY, aboveX, aboveY, landY, color: beadColors[beadCount % beadColors.length] },
    ])

    scheduleDropSound(0.5)
    completeTask(task.id)
  }

  function handleFlightComplete(beadId) {
    setFlyingBeads((beads) => beads.filter((b) => b.id !== beadId))
  }

  function handleDropTask(taskId, targetCol) {
    const task = tasks.find((t) => t.id === taskId)
    if (!task || task.col === targetCol) return
    if (targetCol === 'done') handleComplete(task)
    else moveTask(taskId, targetCol)
  }

  function handleDeleteBoard(id) {
    if (id === activeBoardId) {
      setActiveBoardId(boards.find((b) => b.id !== id)?.id)
    }
    deleteBoard(id)
  }

  const boardTasks = tasks.filter((t) => t.boardId === activeBoardId)

  // the summary of a run is for the moment it ends — not for another device
  // that syncs it hours later
  const lastRun = timer.lastRun
  const freshRun = lastRun && !lastRun.seen && Date.now() - Date.parse(lastRun.endedAt) < 15 * 60_000 ? lastRun : null

  return (
    <div className="min-h-dvh bg-bg md:flex">
      <PullToRefreshIndicator pullY={pullY} refreshing={refreshing} />
      <Navbar
        streakDays={streakDays}
        page={page}
        onNavigate={setPage}
        user={user}
        onSignIn={() => setShowAuth(true)}
        profileName={`${profile.first_name} ${profile.last_name}`.trim()}
        profileAvatar={profile.avatar_url}
        sync={sync}
        companionOn={companion.summoned}
        onToggleCompanion={companion.toggle}
      />

      {/* on tablet/desktop the board fits the window; its panels scroll inside */}
      <main className={`flex-1 min-w-0 flex flex-col pb-tabbar md:pb-0 ${page === 'board' ? 'md:h-dvh md:overflow-hidden' : ''}`}>
        <Suspense fallback={<PageLoading />}>
        {page === 'today' ? (
          <TodayPage
            state={state}
            user={user}
            discipline={discipline}
            onChangeDiscipline={setDiscipline}
            onCompleteTask={handleComplete}
            onToggleTodo={toggleTodo}
            onLogHabit={logHabit}
            onUnlogHabit={unlogHabit}
            onLogLearning={logLearning}
            onNavigate={setPage}
            refreshKey={coachRefresh}
            openRequest={openRequest}
            onOpenHandled={() => setOpenRequest(null)}
          />
        ) : page === 'profile' && user ? (
          <ProfilePage userEmail={user.email} account={account} onSignOut={handleSignOut} onAccountDeleted={handleAccountDeleted} />
        ) : page === 'stats' ? (
          <StatsPage
            categoryCounts={categoryCounts}
            completedTasks={completedTasks}
            onResetStats={resetStats}
            boards={boards}
            tasks={tasks}
            pomodoroHistory={pomodoroHistory}
          />
        ) : page === 'habits' ? (
          <HabitsPage
            habits={habits}
            habitLog={habitLog}
            onAddHabit={addHabit}
            onDeleteHabit={deleteHabit}
            onAddOption={addHabitOption}
            onDeleteOption={deleteHabitOption}
            onUpdateHabit={updateHabit}
            onLogHabit={logHabit}
            onUnlogHabit={unlogHabit}
            weightLog={weightLog}
            onLogWeight={logWeight}
            onRemoveWeight={removeWeight}
            signedIn={!!user}
          />
        ) : page === 'learning' ? (
          <LearningPage
            learningGoals={learningGoals}
            journalEntries={journalEntries}
            onAddGoal={addLearningGoal}
            onUpdateProgress={updateProgress}
            onSetReminder={setReminderInterval}
            onDeleteGoal={deleteLearningGoal}
            onAddJournalEntry={addJournalEntry}
            onEditJournalEntry={editJournalEntry}
            onDeleteJournalEntry={deleteJournalEntry}
            onUpdateGoal={updateLearningGoal}
            onLogLearning={logLearning}
            signedIn={!!user}
          />
        ) : page === 'calendar' ? (
          <CalendarPage
            events={events}
            onAddEvent={addEvent}
            onEditEvent={editEvent}
            onDeleteEvent={deleteEvent}
            onToggleEventDone={toggleEventDone}
          />
        ) : page === 'plan' ? (
          <PlanPage
            planDays={planDays}
            planGoals={planGoals}
            onSetDayTitle={setDayTitle}
            onAddTodo={addTodo}
            onToggleTodo={toggleTodo}
            onEditTodo={editTodo}
            onSetTodoTime={setTodoTime}
            onDeleteTodo={deleteTodo}
            onAddGoal={addGoal}
            onUpdateGoalProgress={updateGoalProgress}
            onDeleteGoal={deleteGoal}
          />
        ) : page === 'notes' ? (
          <NotesPage
            notes={notes}
            onAddNote={addNote}
            onEditNote={editNote}
            onDeleteNote={deleteNote}
          />
        ) : (
          <div className="flex-1 md:min-h-0 flex flex-col w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 md:pt-7 pb-5 md:pb-6">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 mb-4 md:mb-5">
              <div>
                <h1 className="font-display text-[26px] sm:text-[30px] leading-tight text-textPrimary">{t('navBoard')}</h1>
                <p className="mt-0.5 text-[14px] font-bold text-textMuted"><BakuToday /></p>
              </div>
              <BoardSwitcher
                boards={boards}
                activeBoardId={activeBoardId}
                onSelect={setActiveBoardId}
                onAddBoard={addBoard}
                onDeleteBoard={handleDeleteBoard}
              />
            </div>

            {/* phones: today → columns → timer · tablet: today | timer over columns · desktop: today + timer beside columns */}
            <div className="flex-1 md:min-h-0 flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] md:grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[288px_minmax(0,1fr)] lg:gap-x-6 lg:gap-y-3">
              <section
                aria-label={t('todayPanel')}
                className="rounded-3xl bg-surface border-2 border-border p-4 sm:p-5 flex flex-col sm:flex-row lg:flex-col gap-5 sm:items-center lg:items-stretch md:col-start-1 md:row-start-1"
              >
                <Jar beadCount={beadCount} jarRef={jarRef} onReset={resetJar} />
                <div className="hidden sm:block lg:hidden w-0.5 self-stretch bg-border rounded-full" />
                <div className="h-0.5 bg-border rounded-full sm:hidden lg:block" />
                <div className="flex-1 min-w-0">
                  <Stats
                    beadCount={beadCount}
                    weeklyCount={weeklyCount}
                    dailyGoal={dailyGoal}
                    weeklyGoal={weeklyGoal}
                    onSetDailyGoal={setDailyGoal}
                    onSetWeeklyGoal={setWeeklyGoal}
                    onResetWeeklyGoal={resetWeeklyGoal}
                  />
                </div>
              </section>

              <section
                aria-label={t('focusSession')}
                className="order-3 md:order-none flex rounded-3xl bg-surface border-2 border-border p-4 sm:p-5 md:col-start-2 md:row-start-1 lg:col-start-1 lg:row-start-2 lg:min-h-0 lg:overflow-y-auto no-scrollbar"
              >
                <PomodoroTimer
                  timer={timer}
                  tasks={boardTasks.filter((t) => t.col === 'inprog')}
                  learningGoals={learningGoals}
                  onCancel={handlePomodoroCancel}
                  footer={
                    <button
                      type="button"
                      onClick={companion.toggle}
                      aria-pressed={companion.summoned}
                      className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12px] font-extrabold text-textSecondary hover:text-textPrimary"
                    >
                      <PearlIcon size={16} />
                      {companion.summoned ? t('companionDismiss') : t('companionCall')}
                    </button>
                  }
                />
              </section>

              <div className="order-2 md:order-none flex md:min-h-0 md:col-span-2 md:row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:row-span-2">
                <KanbanBoard
                  tasks={boardTasks}
                  onStart={(id) => moveTask(id, 'inprog')}
                  onBack={(id) => moveTask(id, 'todo')}
                  onComplete={handleComplete}
                  onAdd={(name, category, col) => addTask(name, category, activeBoardId, col)}
                  onDelete={deleteTask}
                  onEdit={editTask}
                  onDropTask={handleDropTask}
                  onClearDone={() => clearDone(activeBoardId)}
                  onDetails={(task) => setDetailsTaskId(task.id)}
                  cardRefs={cardRefs}
                />
              </div>
            </div>
          </div>
        )}
        </Suspense>
      </main>

      <AnimatePresence>
        {flyingBeads.map((bead) => (
          <motion.div
            key={bead.id}
            initial={{ x: bead.startX, y: bead.startY, scale: 1, opacity: 1 }}
            animate={{
              x: [bead.startX, bead.aboveX, bead.aboveX, bead.aboveX, bead.aboveX],
              y: [bead.startY, bead.aboveY, bead.landY + 6, bead.landY - 3, bead.landY],
              scale: [1, 1.05, 1, 1.25, 0.6],
              opacity: [1, 1, 1, 1, 0],
            }}
            transition={{
              duration: 0.75,
              times: [0, 0.45, 0.7, 0.85, 1],
              ease: ['easeOut', 'easeIn', 'backOut', 'easeIn'],
            }}
            onAnimationComplete={() => handleFlightComplete(bead.id)}
            style={{
              position: 'fixed', top: 0, left: 0,
              width: 16, height: 16, borderRadius: '50%',
              background: pearlBackground(bead.color), pointerEvents: 'none', zIndex: 50,
            }}
          />
        ))}
      </AnimatePresence>

      <AnimatePresence>
        {breakingBeads.map((burst) => (
          <motion.div
            key={burst.id}
            style={{ position: 'fixed', top: burst.y, left: burst.x, width: 0, height: 0, pointerEvents: 'none', zIndex: 50 }}
          >
            {[0, 1, 2, 3, 4].map((i) => {
              const angle = (i / 5) * Math.PI * 2
              return (
                <motion.div
                  key={i}
                  initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate={{ x: Math.cos(angle) * 24, y: Math.sin(angle) * 24, opacity: 0, scale: 0.3 }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  onAnimationComplete={i === 0 ? () => handleBreakComplete(burst.id) : undefined}
                  style={{ position: 'absolute', width: 6, height: 6, borderRadius: '50%', background: colors.pom }}
                />
              )
            })}
          </motion.div>
        ))}
      </AnimatePresence>

      <Suspense fallback={null}>
        <AnimatePresence>
          {companion.summoned && (
            <Companion
              key="companion"
              initialPos={companion.pos}
              initialSize={companion.size}
              onMove={companion.setPos}
              onResize={companion.setSize}
              onDismiss={companion.dismiss}
              onPulse={pulseTicker}
              timer={timer}
              timerEvent={timerEvent}
              beadCount={beadCount}
              dailyGoal={dailyGoal}
              coachLine={coachLine}
            />
          )}
        </AnimatePresence>

        {detailsTaskId && (
          <TaskDetailsModal
            open={!!tasks.find((x) => x.id === detailsTaskId)}
            onClose={() => setDetailsTaskId(null)}
            task={tasks.find((x) => x.id === detailsTaskId)}
            onSave={(patch) => updateTask(detailsTaskId, patch)}
            signedIn={!!user}
          />
        )}

        <AnimatePresence>
          {passwordRecovery && user ? (
            <ResetPasswordModal key="reset" />
          ) : showAuth ? (
            <AuthModal
              key="auth"
              initialMode={linkError ? 'forgot' : 'login'}
              initialError={authErrorMessage(linkError, t)}
              onClose={() => {
                setShowAuth(false)
                clearLinkError()
              }}
            />
          ) : null}
        </AnimatePresence>
      </Suspense>

      <RunSummary run={freshRun} onClose={timer.dismissSummary} />

      <Suspense fallback={null}>
        {companion.summoned && !companion.introSeen && <CompanionIntro open onClose={companion.markIntroSeen} />}
      </Suspense>

      <GuestImportPrompt
        summary={user ? sync.guestImport : null}
        onAccept={sync.acceptGuestImport}
        onDismiss={sync.dismissGuestImport}
      />
    </div>
  )
}
