<script lang="ts">
  import { onMount } from 'svelte'
  import { goto } from '$app/navigation'
  import { authenticatedFetch, authReady, user } from '$lib/stores'
  import { createAdminReport } from '$lib/admin-report'
  import {
    referralStatuses,
    referralStatusLabels,
    type ReferralList,
    type ReferralPartner
  } from '$lib/referral'
  import InvitationIssuer from '$lib/components/referrals/InvitationIssuer.svelte'
  import ReferralMetrics from '$lib/components/referrals/ReferralMetrics.svelte'
  const report = createAdminReport<ReferralList>(authenticatedFetch)
  let mounted = $state(false),
    days = $state<7 | 30>(30),
    query = $state(''),
    search = $state(''),
    status = $state('all')
  let portalEnabled = $state(false)
  $effect(() => {
    if ($report.data) portalEnabled = !!$report.data.portalEnabled
  })
  let creating = $state(false),
    message = $state(''),
    name = $state(''),
    publicName = $state('')
  const endpoint = $derived(
    '/api/admin/referrals?' + new URLSearchParams({ days: String(days), q: search, status })
  )
  $effect(() => {
    if (mounted) report.load($authReady ? ($user?.uid ?? null) : null, endpoint)
  })
  onMount(() => {
    mounted = true
    return () => report.destroy()
  })
  function reload() {
    report.load($user?.uid ?? null, endpoint, true)
  }
  async function create(event: SubmitEvent) {
    event.preventDefault()
    if (creating || !$user) return
    const uid = $user.uid
    creating = true
    message = ''
    try {
      const response = await authenticatedFetch('/api/admin/referrals', {
        method: 'POST',
        body: JSON.stringify({ name, publicName, message: '', memo: '' })
      })
      const partner = (await response.json()) as ReferralPartner
      if ($user?.uid === uid) await goto('/admin/referrals/' + partner.id)
    } catch (cause) {
      if ($user?.uid === uid)
        message = cause instanceof Error ? cause.message : '登録できませんでした。'
    } finally {
      creating = false
    }
  }
</script>

<svelte:head
  ><title>紹介元の管理 | Koi-Tre</title><meta
    name="robots"
    content="noindex,nofollow"
  /></svelte:head
>
<div class="ops">
  <div class="ops-header">
    <div>
      <p class="eyebrow">協業先から、会話の一歩へ</p>
      <h1>紹介元の管理</h1>
      <p class="ops-intro">
        結婚相談所・イベントごとに紹介リンクを発行し、その後の利用を確認できます。
      </p>
    </div>
  </div>
  {#if portalEnabled && $user}{#key $user.uid}<InvitationIssuer onissued={reload} />{/key}{/if}
  <section class="panel">
    <h2>運営者が紹介元を登録する</h2>
    <form onsubmit={create} class="create-form">
      <label
        >管理名<input
          bind:value={name}
          required
          maxlength="100"
          placeholder="社内で区別する名前"
          disabled={creating}
        /></label
      ><label
        >公開名<input
          bind:value={publicName}
          required
          maxlength="100"
          placeholder="利用者に表示する名前"
          disabled={creating}
        /></label
      ><button class="button primary" disabled={creating} aria-busy={creating}
        >{creating ? '登録中…' : '下書きとして登録'}</button
      >
    </form>
    <p class="ops-muted">本人登録を行わずに、従来の無料体験用の紹介ページを作れます。</p>
    {#if message}<p role="alert" class="error">{message}</p>{/if}
  </section>
  <section class="panel">
    <h2>紹介元と利用状況</h2>
    <form
      class="ops-controls"
      onsubmit={(event) => {
        event.preventDefault()
        search = query.trim()
      }}
    >
      <label
        >名前で検索<input bind:value={query} maxlength="100" placeholder="管理名・公開名" /></label
      ><label
        >状態<select bind:value={status}
          ><option value="all">すべて</option>{#each referralStatuses as value}<option value={value}
              >{referralStatusLabels[value]}</option
            >{/each}</select
        ></label
      ><label
        >期間<select bind:value={days}
          ><option value={7}>直近7日</option><option value={30}>直近30日</option></select
        ></label
      ><button class="button secondary" disabled={$report.pending}>検索</button><button
        class="button secondary"
        type="button"
        onclick={reload}
        disabled={$report.pending}>{$report.pending ? '取得中…' : '更新'}</button
      >
    </form>
    {#if $report.pending}<p role="status">紹介元を読み込んでいます…</p>{:else if $report.error}<p
        role="alert"
        class="error"
      >
        {$report.error}
      </p>
      <button class="button secondary" onclick={reload}>再度読み込む</button>{:else if $report.data}
      {#if !$report.data.enabled}<p class="notice">
          紹介機能は停止しています。編集・素材の確認はできます。紹介ページを公開するには機能の有効化が必要です。
        </p>{/if}
      <div class="partner-list">
        {#each $report.data.partners as partner}<a
            class="partner"
            href={'/admin/referrals/' + partner.id}
            ><div>
              <span class={'status ' + partner.status}>{referralStatusLabels[partner.status]}</span>
              <h3>{partner.name}</h3>
              <p>{partner.publicName}</p>
            </div>
            <div class="partner-counts">
              <span>紹介ページ <strong>{partner.counts.page_view}</strong></span><span
                >体験完了 <strong>{partner.counts.trial_completed}</strong></span
              ><span class="arrow" aria-hidden="true">→</span>
            </div></a
          >{:else}<p class="ops-muted">条件に合う紹介元はありません。</p>{/each}
      </div>
      {#if $report.data.truncated}<p role="status">
          新しい200件を表示しています。名前・状態で絞り込んでください。
        </p>{/if}
      <h3>すべての紹介元の合計</h3>
      <ReferralMetrics report={$report.data.report} />
    {/if}
  </section>
</div>

<style>
  .panel {
    margin: 24px 0;
    padding: 24px;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: var(--surface, #fffdf8);
  }
  .create-form {
    display: flex;
    align-items: end;
    flex-wrap: wrap;
    gap: 16px;
  }
  .create-form label {
    flex: 1;
    min-width: 180px;
  }
  .create-form input {
    display: block;
    width: 100%;
    box-sizing: border-box;
    margin-top: 8px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: white;
    color: var(--ink);
    font: inherit;
  }
  .partner-list {
    display: grid;
    gap: 10px;
    margin: 20px 0 32px;
  }
  .partner {
    display: flex;
    justify-content: space-between;
    gap: 20px;
    padding: 20px;
    border: 1px solid var(--border);
    border-radius: 12px;
    text-decoration: none;
    color: var(--ink);
  }
  .partner:hover {
    border-color: var(--accent);
  }
  .partner h3 {
    margin: 8px 0 4px;
  }
  .partner p {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-sm);
  }
  .partner-counts {
    display: flex;
    align-items: center;
    gap: 20px;
    font-size: var(--text-sm);
  }
  .partner-counts strong {
    margin-left: 6px;
    font-size: 1.25rem;
  }
  .status {
    font-size: 0.75rem;
    border-radius: 20px;
    padding: 4px 10px;
    background: #e9e6df;
  }
  .status.active {
    background: #e1eee3;
    color: #35553d;
  }
  .status.paused {
    background: #f8e8da;
    color: #784828;
  }
  .error {
    color: #9d322b;
  }
  .notice {
    padding: 12px;
    border-left: 3px solid var(--accent);
    background: #f4eee4;
  }
  .arrow {
    font-size: 1.5rem;
  }
  @media (max-width: 600px) {
    .panel {
      padding: 16px;
    }
    .partner {
      flex-direction: column;
      padding: 16px;
    }
    .partner-counts {
      justify-content: space-between;
      gap: 8px;
    }
    .create-form .button {
      width: 100%;
    }
  }
</style>
