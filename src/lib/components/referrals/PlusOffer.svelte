<script lang="ts">
  import { onMount } from 'svelte'
  import { authReady, authenticatedFetch, user } from '$lib/stores'
  import { PLUS_CREDITS, PLUS_PRICE } from '$lib/billing'
  let {
    code,
    publicName,
    follow,
    moving
  }: {
    code: string
    publicName: string
    follow: (event: MouseEvent, target: string) => Promise<void>
    moving: string
  } = $props()
  const endpoint = '/api/me/referral-claim'
  const login = $derived('/login?referral=' + code)
  let nickname = $state(''),
    consent = $state(false),
    busy = $state(''),
    message = $state('')
  let blocked = $state(''),
    expiresAt = $state(''),
    loaded = $state(false)
  async function request(claim = false) {
    if (busy || !$user) return
    const uid = $user.uid
    busy = claim ? 'claim' : 'load'
    message = ''
    try {
      const response = await authenticatedFetch(endpoint, {
        method: claim ? 'POST' : 'GET',
        body: claim ? JSON.stringify({ code, publicName, nickname, consent }) : undefined,
        signal: AbortSignal.timeout(12000)
      })
      const result = await response.json()
      if (uid !== $user?.uid) return
      blocked = result.blocked ?? ''
      expiresAt = result.expiresAt ?? ''
      loaded = true
    } catch (cause) {
      message =
        cause instanceof Error && cause.name !== 'TimeoutError'
          ? cause.message
          : '通信に失敗しました。もう一度お試しください。'
    } finally {
      busy = ''
    }
  }
  onMount(() => {
    if ($user) void request()
  })
</script>

<div class="offer" id="benefit">
  <p class="value">{PLUS_PRICE}円相当・共通{PLUS_CREDITS}枠</p>
  <p>
    新規・既存の無料会員が対象です。すべての紹介を通じて1アカウント1回限り。自動課金はありません。
  </p>
  {#if !$user}<p>Googleでログインし、ニックネームと共有内容を確認して受け取れます。</p>{/if}
  {#if !$authReady}
    <p role="status">ログイン状態を確認しています…</p>
  {:else if !$user}
    <a
      class="button primary"
      href={login}
      aria-disabled={!!moving}
      onclick={(event) => follow(event, login)}
      >{moving === login ? '移動中…' : 'ログインして特典を受け取る'}</a
    >
  {:else if !loaded}
    {#if message}<p class="error" role="alert">{message}</p>
      <button class="button secondary" onclick={() => request()}>再度確認する</button>
    {:else}<p role="status">受取状況を確認しています…</p>{/if}
  {:else if blocked}
    <p class="notice" role="status">
      {blocked} <a class="text-link" href="/account">利用状況を確認</a>
    </p>
  {:else if expiresAt}
    <div class="notice" role="status">
      {#if new Date(expiresAt).getTime() > Date.now()}
        <strong>Plusの紹介特典を受け取りました。</strong>
        <p>
          {new Date(expiresAt).toLocaleString('ja-JP', {
            timeZone: 'Asia/Tokyo'
          })}（日本時間）まで利用できます。
        </p>
        <a class="text-link" href="/#scenes">練習を始める</a>
      {:else}
        <p>紹介特典は受取済みで、利用期間は終了しました。</p>
      {/if}
      <a class="text-link" href="/account">利用枠を確認</a>
    </div>
  {:else}
    <form
      onsubmit={(e) => {
        e.preventDefault()
        void request(true)
      }}
    >
      <label
        >紹介元に見せるニックネーム
        <input
          required
          maxlength="30"
          aria-describedby="privacy"
          bind:value={nickname}
          disabled={!!busy}
        />
      </label>
      <p class="small" id="privacy">
        実名や連絡先は入力しないでください。会話・評価・メールアドレスは共有しません。
      </p>
      <label class="consent"
        ><input type="checkbox" required bind:checked={consent} disabled={!!busy} /><span
          >「{publicName}」にニックネーム・受取日・特典の状態を共有することに同意します。</span
        ></label
      >
      {#if message}<p class="error" role="alert">{message}</p>{/if}
      <button
        class="button primary"
        disabled={!!busy || !nickname.trim() || !consent}
        aria-busy={!!busy}>{busy ? '受け取り中…' : 'Plusを1か月無料で受け取る'}</button
      >
    </form>
  {/if}
  <p class="small">
    受取時から翌月同日（同日がない月は月末）の同じ時刻まで有効です。終了後は無料プランに戻ります。
  </p>
</div>

<style>
  .offer {
    display: grid;
    gap: 0.65rem;
    max-width: 31rem;
    text-align: left;
    padding: 0.7rem 0 1.5rem;
    overflow-wrap: anywhere;
    scroll-margin-top: 2rem;
  }
  .value {
    color: var(--accent);
    font-weight: 700;
    font-size: clamp(1.1rem, 1.6vw, 1.35rem);
  }
  p,
  label {
    line-height: 1.7;
  }
  .small {
    color: #695760;
  }
  form {
    display: grid;
    gap: 0.5rem;
    padding: 1rem 0;
    border-block: 1px solid var(--rule);
  }
  label {
    min-width: 0;
    font-weight: 600;
  }
  input:not([type='checkbox']) {
    width: 100%;
    min-width: 0;
    display: block;
    background: white;
    border: 1px solid #97848b;
    border-radius: 8px;
    padding: 0.65rem;
    margin-top: 0.35rem;
  }
  label.consent {
    display: flex;
    align-items: start;
    gap: 0.65rem;
    font-weight: 400;
    font-size: var(--text-sm);
    padding: 0.4rem 0;
    cursor: pointer;
  }
  input[type='checkbox'] {
    width: 1.25rem;
    height: 1.25rem;
    flex: none;
    accent-color: var(--accent);
    margin-top: 0.1rem;
  }
  .text-link {
    display: inline-block;
    margin: 0.5rem 0.7rem 0 0;
  }
  .button {
    width: 100%;
    padding-inline: 0.65rem;
  }
  @media (min-width: 701px) {
    .offer {
      margin-right: 1.25rem;
    }
  }
  @media (max-width: 700px) {
    .offer {
      margin: auto;
    }
    .value {
      text-align: center;
    }
  }
</style>
