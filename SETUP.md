# inji — intizam sistemi: quraşdırma və iPhone Shortcuts

Bu sənəd iki hissədən ibarətdir:

1. **Server tərəfi.** Bunu bir dəfə edirsən. Supabase cədvəlləri, Edge Functions, açarlar və cron.
2. **iPhone tərəfi.** Ana ekrana əlavə etmək, bildirişlər və Shortcuts avtomatlaşdırmaları.

Hər şey pulsuz tier-lərdə işləyir: Supabase Free, Web Push (VAPID), Google Gemini API free tier, Cloudflare.

---

## 1. Server tərəfi

### 1.1 Alətlər

```bash
brew install supabase/tap/supabase
supabase login                      # və ya: export SUPABASE_ACCESS_TOKEN=<dashboard → Account → Access Tokens>
```

Layihənin ref-i: `glaldhexbsgldpseuywe` (`VITE_SUPABASE_URL`-in içində də var).

### 1.2 Cədvəllər

`supabase/migrations/20261216120000_discipline.sql` faylını **SQL Editor**-də işlət və ya:

```bash
supabase link --project-ref glaldhexbsgldpseuywe
supabase db push
```

Bu miqrasiya yalnız yeni cədvəllər əlavə edir. `user_data` və `profiles` cədvəllərinə toxunmur. Təkrar işlətmək təhlükəsizdir.

### 1.3 Gizli açarlar (secrets)

Açarlar heç vaxt koda yazılmır. Repodan **kənarda** bir fayl yarat, məsələn `~/inji-secrets.env`:

```bash
GEMINI_API_KEY=...                  # https://aistudio.google.com/apikey
VAPID_PUBLIC_KEY=...                # npx web-push generate-vapid-keys
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=https://inji.narix.az
CRON_SECRET=...                     # openssl rand -hex 32
```

Sonra:

```bash
supabase secrets set --project-ref glaldhexbsgldpseuywe --env-file ~/inji-secrets.env
rm ~/inji-secrets.env
```

`SUPABASE_URL` və `SUPABASE_SERVICE_ROLE_KEY`-i Supabase funksiyalara özü verir.

> VAPID açarlarını dəyişsən, bütün cihazlar bildirişləri yenidən aktivləşdirməlidir.

### 1.4 Edge Functions

```bash
supabase functions deploy --project-ref glaldhexbsgldpseuywe
```

Avtomatik: repoya `SUPABASE_ACCESS_TOKEN` secret-i əlavə olunubsa (Settings → Secrets and variables → Actions), `.github/workflows/deploy-functions.yml` funksiyaları `main`-də `supabase/functions/` dəyişəndə özü deploy edir. Əl ilə: Actions → Deploy Supabase functions → Run workflow.

| Funksiya | Kim çağırır | Nə edir |
|---|---|---|
| `push`   | tətbiq | VAPID public key-i qaytarır, test push göndərir |
| `ai`     | tətbiq (daxil olmuş istifadəçi) | habit/learning/coach söhbəti (Gemini), "gecikdirsəm nə olar?" |
| `tick`   | pg_cron, hər 5 dəqiqə | səhər planı, vaxtı çatan və güclənən xatırlatmalar, axşam hesabatı |
| `status` | iPhone Shortcuts | `{ locked, pending, message, items }`, həmçinin bir işi "edildi" etmək |

Hər funksiya zəng edəni özü yoxlayır: istifadəçi token-i, `CRON_SECRET` və ya şəxsi status token-i. Ona görə `config.toml`-da `verify_jwt = false` yazılıb.

### 1.5 Cron (pg_cron + pg_net)

`supabase/cron.sql`-u aç və iki yer tutucunu dəyiş:

- `https://<project-ref>.supabase.co/functions/v1` → `https://glaldhexbsgldpseuywe.supabase.co/functions/v1`
- `<the same value as the CRON_SECRET ...>` → 1.3-dəki `CRON_SECRET`

Sonra onu SQL Editor-də işlət. Dəyərlər Supabase Vault-da saxlanır, repoya düşmür.

Yoxlamaq üçün:

```sql
select jobid, jobname, schedule from cron.job;
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
select status_code, content from net._http_response order by created desc limit 5;
```

### 1.6 Frontend

Cloudflare build-də əvvəlki kimi `VITE_SUPABASE_URL` və `VITE_SUPABASE_ANON_KEY` lazımdır. Yeni dəyişən **tələb olunmur**: VAPID public key-i tətbiq `push` funksiyasından özü alır.

```bash
npm run build && npx wrangler deploy
```

### 1.7 Əl ilə test

```bash
# tick: müəyyən istifadəçi üçün "quru" işləmə (heç nə göndərilmir və yazılmır)
curl -s -X POST https://glaldhexbsgldpseuywe.supabase.co/functions/v1/tick \
  -H "x-cron-secret: $CRON_SECRET" -H 'Content-Type: application/json' \
  -d '{"dryRun":true}'

# status
curl -s "https://glaldhexbsgldpseuywe.supabase.co/functions/v1/status?token=<token>"
```

---

## 2. iPhone tərəfi

### 2.1 Ana ekrana əlavə et və bildirişləri aç

iOS 16.4 və ya daha yeni versiya lazımdır.

1. **Safari**-də `https://inji.narix.az` aç və daxil ol.
2. **Paylaş** düyməsinə toxun, sonra **Ana ekrana əlavə et**.
3. inji-ni **Ana ekrandakı ikondan** aç. Safari tabından bildiriş işləmir.
4. **Bu gün**, sonra **Nəzarətçi**, sonra **Bildirişləri aktivləşdir**. "İcazə ver"-ə toxun.
5. **Test göndər** düyməsinə toxun. Kilid ekranında Sədəfin mesajı görünməlidir.

Elə orada nəzarətçini də tənzimlə: ton, səhər/axşam saatları, səssiz saatlar, kilid rejimi.

### 2.2 Status linki

**Nəzarətçi**, sonra **Link yarat**, sonra **Linki kopyala**. Link belə görünür:

```
https://glaldhexbsgldpseuywe.supabase.co/functions/v1/status?token=<48 simvol>
```

Link yalnız bir dəfə göstərilir. Onu **Notes**-da saxla və ya birbaşa Shortcuts-a yapışdır. Link itsə, "Yeni link yarat" düyməsini bas. Köhnə link dərhal işləməz olur.

Cavab nümunəsi:

```json
{
  "locked": true,
  "pending": 2,
  "message": "🔒 2 iş gözləyir: İdman, Hesabatı göndər. Əvvəlcə bunları bitir.",
  "items": [{ "key": "habit:…", "title": "İdman", "late": true, "blocking": true }, …],
  "titles": ["İdman", "Hesabatı göndər"]
}
```

Kilid rejimləri (Nəzarətçi ayarlarında):

- **Söndür**: həmişə `locked: false`.
- **Gecikəndə**: vaxtı keçib edilməyən iş varsa kilidli.
- **Hamısı bitənə qədər**: bu günün bütün işləri bitənə qədər kilidli.

### 2.3 Shortcut A: "inji kilidi" (köməkçi qısayol)

**Shortcuts**, sonra **+** (yeni qısayol), adını `inji kilidi` qoy:

1. **URL**: status linkin.
2. **Get Contents of URL**: Method `GET`.
3. **Get Dictionary Value**: Key `locked`, from *Contents of URL*.
4. **If** *Dictionary Value* **is** `1` (Shortcuts JSON-dakı `true`-nu `1` kimi göstərir; işləməsə, "is true" seç):
   - **Get Dictionary Value**: Key `message`, from *Contents of URL*.
   - **Show Notification**: *Dictionary Value*.
   - **Open App**: `inji` (Ana ekrandakı veb tətbiq Shortcuts-da "inji" adı ilə görünür).
   - **Stop This Shortcut**.
5. **End If**.

### 2.4 Avtomatlaşdırma B: "Instagram/TikTok açılanda"

**Shortcuts**, sonra **Automation**, sonra **+**, sonra **App**:

1. **App**: Instagram, TikTok (və istədiyin başqa tətbiqlər), **Is Opened** seçili olsun.
2. **Run Immediately** seç, **Notify When Run**-ı söndür.
3. Əməliyyat: **Run Shortcut**, sonra `inji kilidi`.

Nəticə: işlər gecikibsə, Instagram açılan kimi bildiriş çıxır və səni inji-yə qaytarır. Hər şey bitibsə, Instagram normal açılır.

> Bu tam blok deyil. Shortcuts tətbiqi bağlaya bilmir, yalnız ekranı inji-yə dəyişir. Daha sərt variant: əlavə olaraq **Screen Time**-da Instagram/TikTok üçün limit qoy.

### 2.5 Avtomatlaşdırma C: səhər

**Automation**, sonra **+**, sonra **Time of Day**, sonra `08:00`, **Daily**, **Run Immediately**:

1. **Get Contents of URL**: status linkin.
2. **Get Dictionary Value**: `message`.
3. **Show Notification**: *Dictionary Value*.
4. **Open App**: `inji`. "Bu gün" səhifəsi açılır.

Səhər push-u serverdən onsuz da gəlir. Bu avtomatlaşdırma onun üstündən inji-ni ekrana çıxarır.

### 2.6 Shortcut D: "Tapşırığı bitir"

Yeni qısayol, adı `inji: bitir`:

1. **URL**: status linkin.
2. **Get Contents of URL**.
3. **Get Dictionary Value**: Key `items`.
4. **Choose from List**: *Dictionary Value*. Prompt: "Hansını bitirdin?"
5. **Get Dictionary Value**: Key `key`, from *Chosen Item*.
6. **Text**: `<status linkin>&complete=` + *Dictionary Value*.
   - Vərdiş və öyrənmə üçün dəqiqə əlavə et: `&minutes=30`
   - Qeyd əlavə et: `&note=ayaq%20günü`
7. **Get Contents of URL**: *Text*.
8. **Get Dictionary Value**: `message`, sonra **Show Notification**.

Qısa variant: `…&complete=next` siyahıdakı ilk gözləyən işi edildi edir.

Server bitirməni tətbiqin sinxron mühərriki ilə eyni qaydada yazır (`updated_at` yoxlaması). Ona görə telefonda açıq qalan inji-nin dəyişikliyini heç vaxt silmir: toqquşma olanda yenidən oxuyub təkrar cəhd edir. Açıq tətbiq dəyişikliyi bir dəqiqə ərzində görür.

---

## 3. Nə harada saxlanır

| Data | Harada | Kim yazır |
|---|---|---|
| tapşırıqlar, plan, vərdişlər, öyrənmə, nəzarətçi ayarları | `user_data.data` (JSONB, `schemaVersion: 3`) | tətbiq; `status?complete=` şərti yazma ilə |
| push abunələri | `push_subscriptions` | tətbiq |
| nəzarətçinin mesajları | `coach_messages` | `tick`, `push` |
| xatırlatma sayğacları | `nudge_log` | `tick` |
| axşam hesabatları | `daily_reports` | `tick` |
| AI söhbətləri | `ai_messages` | `ai` |
| status token-i (yalnız hash) | `status_tokens` | `rotate_status_token()` RPC |

## 4. Problemlərin həlli

- **Test push gəlmir.** inji Ana ekrandan açılıb? iPhone Ayarlar, Bildirişlər, inji icazəsi var? Focus rejimi bildirişləri saxlamır? Bildirişləri söndürüb yenidən aç.
- **Səhər/axşam push-u gəlmir.** `cron.job_run_details` və `net._http_response` sorğularına bax (1.5). Səssiz saatları və "gündə ən çox bildiriş" limitini yoxla.
- **AI cavab vermir.** Gemini pulsuz limiti dolub ola bilər. Bu halda xatırlatmalar hazır mətnlərlə yenə gedir. Funksiya loglarına bax: Supabase, Edge Functions, `tick`/`ai`, Logs.
- **Supabase Free layihəsi pauza olundu.** 7 gün fəaliyyət olmayanda olur. Dashboard-dan "Restore" et.
