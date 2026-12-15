<script lang="ts">
  import { onMount } from 'svelte'
  import PartnerSignIn from '$lib/components/referrals/PartnerSignIn.svelte'
  import CopyButton from '$lib/components/CopyButton.svelte'
  import type { ReferralPortal } from '$lib/referral'
  let portal = $state<ReferralPortal | null>(null),
    page = $state(1),
    signedOut = $state(false)
  let pending = $state(''),
    message = $state('')
  const endpoint = '/api/referrals/partner'
  async function load(next = 1) {
    if (pending) return
    pending = 'load'
    message = ''
    try {
      const res = await fetch(endpoint + '?page=' + next, {
        cache: 'no-store',
        signal: AbortSignal.timeout(12000)
      })
      if (res.status === 401) {
        signedOut = true
        portal = null
        return
      }
      const data = await res.json()
      if (!res.ok) {
        portal = null
        message = data.message || '読み込めませんでした。'
        return
      }
      portal = data
      page = next
      signedOut = false
    } catch {
      message = '一覧を取得できませんでした。時間をおいてお試しください。'
    } finally {
      pending = ''
    }
  }
  async function logout() {
    if (pending) return
    pending = 'logout'
    message = ''
    try {
      const res = await fetch(endpoint, { method: 'DELETE', signal: AbortSignal.timeout(12000) })
      if (!res.ok) throw Error()
      portal = null
      signedOut = true
    } catch {
      message = 'ログアウトできませんでした。もう一度お試しください。'
    } finally {
      pending = ''
    }
  }
  onMount(() => {
    void load()
    const refresh = () => {
      if (!portal || pending) return
      if (document.hidden) return
      portal = null
      void load(page)
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  })
</script>

<svelte:head><title>紹介元マイページ | Koi-Tre</title></svelte:head>
<svelte:window
  onpageshow={(event) => {
    if (event.persisted) {
      portal = null
      void load()
    }
  }}
/>
{#if signedOut}
  <PartnerSignIn />
{:else}
  <div class="partner">
    <div class="top">
      <h1>紹介元マイページ</h1>
      {#if portal}<button
          class="button secondary"
          onclick={logout}
          disabled={!!pending}
          aria-busy={pending === 'logout'}
          >{pending === 'logout' ? 'ログアウト中…' : 'ログアウト'}</button
        >{/if}
    </div>
    {#if message}
      <p class="error" role="alert">{message}</p>
      <button class="button secondary" disabled={!!pending} onclick={() => load(page)}
        >再読み込み</button
      >
    {/if}
    {#if portal}
      <section class="card">
        <h2>{portal.publicName}の紹介URL</h2>
        <p>このURLを紹介したい方にお渡しください。</p>
        <div class="share">
          <input aria-label="配布用の紹介URL" readonly value={portal.url} />
          <CopyButton text={portal.url} label="紹介URLをコピー" />
        </div>
        <p class="small muted">
          次回はこのマイページから、{portal.loginMethod === 'google'
            ? '登録したGoogleアカウント'
            : '登録したメールアドレス'}でログインしてください。
        </p>
      </section>
      <section aria-busy={pending === 'load'}>
        <div class="top">
          <h2>特典を受け取った方</h2>
          <button class="button secondary" disabled={!!pending} onclick={() => load(page)}
            >{pending === 'load' ? '更新中…' : '更新'}</button
          >
        </div>
        <p class="small muted">受取日は日本時間です。</p>
        {#if portal.recipients.length}
          <table>
            <thead
              ><tr
                ><th scope="col">ニックネーム</th><th scope="col">受取日</th><th scope="col"
                  >特典の状態</th
                ></tr
              ></thead
            >
            <tbody
              >{#each portal.recipients as recipient}
                <tr
                  ><td>{recipient.nickname}</td><td>{recipient.receivedOn}</td><td
                    >{recipient.status}</td
                  ></tr
                >
              {/each}</tbody
            >
          </table>
        {:else}<p class="empty">まだ特典を受け取った方はいません。</p>{/if}
        {#if page > 1 || portal.more}
          <div class="top">
            <button
              class="button secondary"
              disabled={!!pending || page <= 1}
              onclick={() => load(page - 1)}>前へ</button
            >
            <span aria-live="polite">{page}ページ</span>
            <button
              class="button secondary"
              disabled={!!pending || !portal.more}
              onclick={() => load(page + 1)}>次へ</button
            >
          </div>
        {/if}
      </section>
    {:else if pending === 'load'}<p role="status">読み込んでいます…</p>{/if}
  </div>
{/if}

<style>
  .partner {
    width: min(100%, 49rem);
    margin: clamp(1.5rem, 4vw, 3rem) auto 4rem;
    overflow-wrap: anywhere;
  }
  h1 {
    font-size: var(--heading-md);
  }
  h2 {
    font-size: var(--heading-sm);
  }
  .top,
  .share {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .card {
    padding: clamp(1rem, 4vw, 2rem);
    margin: 1.25rem 0 2.25rem;
  }
  .share {
    gap: 0.25rem 1rem;
    margin: 0.65rem 0;
  }
  input {
    min-width: 0;
    flex: 1 1 19rem;
    border: 1px solid #97848b;
    padding: 0.75rem;
    border-radius: 8px;
    background: white;
    font-size: 1rem;
  }
  table {
    width: 100%;
    margin: 1rem 0;
    table-layout: fixed;
    font-size: clamp(0.8125rem, 2.5vw, 1rem);
  }
  th,
  td {
    text-align: left;
    padding: 1rem clamp(0.25rem, 2vw, 1rem);
    border-bottom: 1px solid var(--border);
    font-variant-numeric: tabular-nums;
  }
  th {
    background: var(--surface-soft);
  }
  th:first-child {
    width: 39%;
  }
  @media (max-width: 370px) {
    .top h1 {
      font-size: 1.2rem;
    }
    .top .button {
      padding-inline: 0.55rem;
      font-size: 0.8125rem;
    }
    .top {
      gap: 0.25rem;
    }
    .card h2 {
      font-size: 1.125rem;
    }
  }
  .empty {
    padding: 2rem 0.75rem;
    text-align: center;
    border-block: 1px solid var(--border);
    margin-top: 1rem;
  }
  .button {
    font-size: var(--text-sm);
    padding: 0.5rem 0.85rem;
  }
  .error {
    margin: 1rem 0;
  }
</style>
