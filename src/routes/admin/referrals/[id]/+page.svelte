<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/state'
  import { authenticatedFetch, authReady, user } from '$lib/stores'
  import { createAdminReport } from '$lib/admin-report'
  import {
    referralCta,
    referralTitle,
    referralStatusLabels,
    referralText,
    referralUrl,
    type ReferralPartner,
    type ReferralReport,
    type ReferralStatus
  } from '$lib/referral'
  import InvitationIssuer from '$lib/components/referrals/InvitationIssuer.svelte'
  import { PLUS_CREDITS, PLUS_PRICE } from '$lib/billing'
  import CopyButton from '$lib/components/CopyButton.svelte'
  import ReferralMetrics from '$lib/components/referrals/ReferralMetrics.svelte'
  type Detail = {
    enabled: boolean
    registration: { registered: boolean; expiresAt: string | null } | null
    partner: ReferralPartner
    report: ReferralReport
    audits: { action: string; revision: number; createdAt: string }[]
  }
  const report = createAdminReport<Detail>(authenticatedFetch)
  let mounted = $state(false),
    days = $state<7 | 30>(30),
    draft = $state<ReferralPartner | null>(null),
    loaded = $state('')
  let pending = $state(''),
    message = $state(''),
    failed = $state(false)
  const endpoint = $derived('/api/admin/referrals/' + page.params.id)
  const reportPath = $derived(endpoint + '?days=' + days)
  $effect(() => {
    if (mounted) report.load($authReady ? ($user?.uid ?? null) : null, reportPath)
  })
  $effect(() => {
    const partner = $report.data?.partner,
      key = partner ? partner.id + ':' + partner.revision : ''
    if (!$user) {
      draft = null
      loaded = ''
    } else if (partner && key !== loaded) {
      draft = { ...partner }
      loaded = key
    }
  })
  onMount(() => {
    mounted = true
    return () => report.destroy()
  })
  const reload = () => report.load($user?.uid ?? null, reportPath, true)
  async function save(status?: ReferralStatus) {
    if (!draft || pending || !$user) return
    const uid = $user.uid
    pending = status ?? 'save'
    message = ''
    failed = false
    try {
      const response = await authenticatedFetch(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ ...draft, status: status ?? draft.status })
      })
      const saved = (await response.json()) as ReferralPartner
      if ($user?.uid === uid) {
        draft = saved
        loaded = saved.id + ':' + saved.revision
        message =
          status === 'active'
            ? '紹介ページを公開しました。'
            : status === 'paused'
              ? '新しい紹介の受付を停止しました。'
              : '保存しました。'
        reload()
      }
    } catch (cause) {
      if ($user?.uid === uid) {
        failed = true
        message = cause instanceof Error ? cause.message : '保存できませんでした。'
      }
    } finally {
      pending = ''
    }
  }
  async function download(kind: 'qr' | 'csv') {
    if (pending || !$user) return
    const uid = $user.uid
    pending = kind
    message = ''
    failed = false
    try {
      const response = await authenticatedFetch(
        endpoint + '/' + kind + (kind === 'csv' ? '?days=' + days : '')
      )
      const blob = await response.blob()
      if ($user?.uid !== uid) return
      const url = URL.createObjectURL(blob),
        link = document.createElement('a')
      link.href = url
      link.download = kind === 'qr' ? 'koi-tre-referral-qr.png' : 'koi-tre-referral-report.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      message = kind === 'qr' ? 'QR画像を保存しました。' : '集計CSVを保存しました。'
    } catch (cause) {
      if ($user?.uid === uid) {
        failed = true
        message = cause instanceof Error ? cause.message : '取得できませんでした。'
      }
    } finally {
      pending = ''
    }
  }
</script>

<svelte:head
  ><title>紹介元の編集 | Koi-Tre</title><meta
    name="robots"
    content="noindex,nofollow"
  /></svelte:head
>
<div class="ops">
  <a class="back" href="/admin/referrals">← 紹介元の一覧</a>
  <div class="ops-header">
    <div>
      <p class="eyebrow">紹介の案内と、利用の記録</p>
      <h1>紹介元の編集</h1>
    </div>
  </div>
  {#if message}<p class:error={failed} class="result" role={failed ? 'alert' : 'status'}>
      {message}
    </p>{/if}
  {#if $report.pending}<p role="status">読み込んでいます…</p>{:else if $report.error}<p
      class="error"
      role="alert"
    >
      {$report.error}
    </p>
    <button class="button secondary" onclick={reload}>再度読み込む</button
    >{:else if $report.data && draft}
    {#if !$report.data.enabled}<p class="notice">
        紹介機能全体が停止中です。公開中の紹介元も、現在は紹介ページを利用できません。
      </p>{/if}
    {#if $report.data.registration?.registered}
      <p class="notice">
        本人登録済みです。公開中の紹介ページから、対象の方がPlusの紹介特典を受け取れます。
      </p>
    {:else if $report.data.registration && draft.status !== 'paused'}
      {#key draft.id}<InvitationIssuer
          id={draft.id}
          expiresAt={$report.data.registration.expiresAt}
          disabled={!!pending}
        />{/key}
    {/if}
    <div class="columns">
      <section class="panel">
        <div class="section-heading">
          <h2>紹介元の情報</h2>
          <span class="state">{referralStatusLabels[$report.data.partner.status]}</span>
        </div>
        <form
          onsubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <label
            >管理名<input
              bind:value={draft.name}
              required
              maxlength="100"
              disabled={!!pending}
            /></label
          ><label
            >公開名<input
              bind:value={draft.publicName}
              required
              maxlength="100"
              disabled={!!pending}
            /></label
          ><label
            >利用者への案内文<textarea
              bind:value={draft.message}
              rows="4"
              maxlength="400"
              disabled={!!pending}
            ></textarea></label
          ><label
            >運営用メモ <small>公開されません</small><textarea
              bind:value={draft.memo}
              rows="3"
              maxlength="1000"
              disabled={!!pending}
            ></textarea></label
          >
          <div class="actions">
            <button class="button primary" disabled={!!pending} aria-busy={pending === 'save'}
              >{pending === 'save' ? '保存中…' : '変更を保存'}</button
            >{#if draft.status !== 'active'}<button
                class="button secondary"
                type="button"
                disabled={!!pending}
                onclick={() => save('active')}
                >{pending === 'active' ? '公開中…' : '保存して公開'}</button
              >{:else}<button
                class="button secondary"
                type="button"
                disabled={!!pending}
                onclick={() => save('paused')}
                >{pending === 'paused' ? '停止中…' : '紹介の受付を停止'}</button
              >{/if}
          </div>
        </form>
      </section>
      <section class="panel preview">
        <p class="eyebrow">案内ページの内容</p>
        <p class="public-name">{draft.publicName || '紹介元の公開名'}からのご紹介</p>
        <h2>{$report.data.registration?.registered ? 'Plusが1か月無料' : referralTitle}</h2>
        {#if $report.data.registration?.registered}<p>
            {PLUS_PRICE}円相当・共通{PLUS_CREDITS}枠。無料会員につき1回限り。
          </p>{/if}
        <img src="/images/cafe-conversation.jpg" alt="" width="1448" height="1086" />
        {#if draft.message}<p class="public-message">{draft.message}</p>{/if}
        <div class="preview-cta">{referralCta}</div>
        <p class="ops-muted">
          これは管理画面内のプレビューです。変更を保存すると専用ページに反映されます。
        </p>
      </section>
    </div>
    <section class="panel">
      <h2>紹介を受ける方への配布用URL・QR</h2>
      <p class="ops-muted">
        「公開中」のときに利用できます。このURLから紹介元の登録や管理はできません。
      </p>
      <label>配布用の紹介URL<input value={referralUrl(draft.code)} readonly /></label><CopyButton
        text={referralUrl(draft.code)}
        label="紹介リンクをコピー"
      />
      <div class="actions">
        <button class="button secondary" onclick={() => download('qr')} disabled={!!pending}
          >{pending === 'qr' ? 'QRを作成中…' : 'QR画像を保存（PNG）'}</button
        >{#if $report.data.partner.status === 'active' && $report.data.enabled}<a
            class="text-link"
            href={'/r/' + draft.code + '?analytics=off'}
            target="_blank"
            rel="noopener">公開ページを確認 ↗</a
          >{/if}
      </div>
      <label
        >紹介文<textarea
          value={referralText($report.data.partner, $report.data.registration?.registered)}
          rows="5"
          readonly
        ></textarea></label
      ><CopyButton
        text={referralText($report.data.partner, $report.data.registration?.registered)}
        label="紹介文をコピー"
      /><a href="/share" target="_blank" rel="noopener">共通の紹介画像・A4案内を見る ↗</a>
    </section>
    <section class="panel">
      <div class="section-heading">
        <h2>この紹介元の利用状況</h2>
        <div class="actions">
          <label
            >期間<select bind:value={days} disabled={!!pending}
              ><option value={7}>直近7日</option><option value={30}>直近30日</option></select
            ></label
          ><button class="button secondary" onclick={() => download('csv')} disabled={!!pending}
            >{pending === 'csv' ? 'CSVを作成中…' : '集計CSVを保存'}</button
          ><button class="button secondary" onclick={reload} disabled={!!pending}>更新</button>
        </div>
      </div>
      <ReferralMetrics report={$report.data.report} />
    </section>
    <details class="panel">
      <summary>直近の操作履歴</summary>
      <ul>
        {#each $report.data.audits as audit}<li>
            {new Date(audit.createdAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })} · {audit.action ===
            'created'
              ? '登録'
              : audit.action === 'invited'
                ? '登録用URLを発行'
                : audit.action === 'verified'
                  ? '本人登録・公開'
                  : (referralStatusLabels[audit.action as ReferralStatus] ?? '更新')} · 版{audit.revision}
          </li>{/each}
      </ul>
    </details>
  {/if}
</div>

<style>
  .back {
    display: inline-block;
    margin-bottom: 12px;
  }
  .panel {
    padding: 24px;
    margin: 20px 0;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: #fffdf8;
    min-width: 0;
  }
  .columns {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 20px;
  }
  .columns .panel {
    margin-bottom: 0;
  }
  .section-heading {
    display: flex;
    justify-content: space-between;
    align-items: start;
    flex-wrap: wrap;
    gap: 16px;
  }
  .state {
    background: #e7e9df;
    padding: 5px 12px;
    border-radius: 20px;
    font-size: var(--text-sm);
  }
  label {
    display: block;
    margin: 16px 0 10px;
    font-size: var(--text-sm);
  }
  label small {
    color: var(--muted);
    margin-left: 8px;
  }
  input,
  textarea,
  select {
    display: block;
    box-sizing: border-box;
    width: 100%;
    margin-top: 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    background: white;
    color: var(--ink);
    font: inherit;
  }
  input[readonly],
  textarea[readonly] {
    background: #f5f4ee;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-top: 18px;
  }
  .actions label {
    margin: 0;
  }
  .preview {
    background: var(--surface);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
  }
  .preview h2 {
    font-size: clamp(1.7rem, 3vw, 2.5rem);
    line-height: 1.6;
    word-break: auto-phrase;
  }
  .public-name {
    overflow-wrap: anywhere;
    color: var(--accent);
    font-size: var(--text-sm);
  }
  .public-message {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .preview-cta {
    background: var(--accent);
    color: white;
    padding: 15px 20px;
    border-radius: 2rem;
    text-align: center;
    margin: 8px 0;
  }
  .notice,
  .result {
    padding: 16px;
    border-radius: 8px;
    background: #eaf0e5;
  }
  .error {
    color: #99382f;
    background: #fbefeb;
  }
  .notice {
    background: #f6eee0;
  }
  summary {
    cursor: pointer;
  }
  li {
    margin: 10px 0;
    font-size: var(--text-sm);
  }
  @media (max-width: 760px) {
    .columns {
      grid-template-columns: 1fr;
      gap: 0;
    }
    .panel {
      padding: 18px;
    }
    .actions .button {
      flex: 1;
      min-width: 160px;
    }
  }
</style>
