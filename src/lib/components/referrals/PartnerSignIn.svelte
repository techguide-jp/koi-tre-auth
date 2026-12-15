<script lang="ts">
  import { tick } from 'svelte'
  let { invite = '' }: { invite?: string } = $props()
  let publicName = $state(''),
    email = $state(''),
    code = $state(''),
    challengeId = $state('')
  let pending = $state(''),
    message = $state(''),
    sent = $state('')
  let codeInput = $state<HTMLInputElement>()
  async function submit(action: 'send' | 'resend' | 'verify') {
    if (pending) return
    pending = action
    message = ''
    sent = ''
    const verifying = action === 'verify'
    try {
      const response = await fetch('/api/referrals/partner', {
        method: verifying ? 'PUT' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          ...(invite ? { invite, publicName } : {}),
          ...(verifying ? { challengeId, code } : {})
        }),
        signal: AbortSignal.timeout(15000)
      })
      const data = await response.json()
      if (!response.ok) {
        message = data.message || '操作を完了できませんでした。'
        return
      }
      if (verifying) {
        location.replace('/partner')
        return
      }
      challengeId = data.challengeId
      code = ''
      sent = action === 'resend' ? '再送を受け付けました。最新のコードを入力してください。' : ''
    } catch {
      message = '通信できませんでした。接続を確認して、もう一度お試しください。'
    } finally {
      pending = ''
      await tick()
      if (challengeId) codeInput?.focus()
    }
  }
</script>

<section class="card sign-in">
  <h1>{challengeId ? 'メールをご確認ください' : invite ? '紹介元の登録' : '紹介元のログイン'}</h1>
  <form
    onsubmit={(event) => {
      event.preventDefault()
      void submit(challengeId ? 'verify' : 'send')
    }}
  >
    {#if challengeId}
      <p>
        {email.trim()}{invite
          ? ' に確認コードを送りました。'
          : ' が登録済みの場合、確認コードが届きます。'}10分以内にご入力ください。
      </p>
      {#if invite}<p class="notice">
          認証後に「{publicName.trim()}」として紹介ページを公開します。
        </p>{/if}
      <label
        >確認コード（6桁）
        <input
          class="code"
          bind:this={codeInput}
          bind:value={code}
          type="text"
          inputmode="numeric"
          pattern={'[0-9]{6}'}
          maxlength="6"
          autocomplete="one-time-code"
          required
          disabled={!!pending}
        />
      </label>
    {:else}
      {#if invite}
        <label
          >表示名
          <input
            required
            maxlength="100"
            bind:value={publicName}
            disabled={!!pending}
            aria-describedby="publication"
          />
          <span id="publication" class="muted small"
            >この名前が紹介ページに掲載されます。団体名や活動名を入力してください。</span
          >
        </label>
      {:else}
        <p>登録したメールアドレスに確認コードを送ります。</p>
      {/if}
      <label
        >メールアドレス<input
          autocomplete="email"
          type="email"
          required
          maxlength="254"
          bind:value={email}
          disabled={!!pending}
        /></label
      >
      {#if invite}<p class="muted small">
          メールアドレスは次回のログインにも使います。紹介ページには掲載されません。
        </p>{/if}
    {/if}
    {#if message}<p class="error" role="alert">{message}</p>{/if}
    {#if sent}<p class="notice" role="status">{sent}</p>{/if}
    <button
      class="button primary"
      disabled={!!pending}
      aria-busy={pending === 'send' || pending === 'verify'}
    >
      {pending === 'send'
        ? '送信中…'
        : pending === 'verify'
          ? '確認中…'
          : !challengeId
            ? '確認コードを送る'
            : invite
              ? '認証して公開する'
              : 'ログインする'}
    </button>
    {#if challengeId}
      <button
        type="button"
        class="button secondary"
        disabled={!!pending}
        aria-busy={pending === 'resend'}
        onclick={() => submit('resend')}
        >{pending === 'resend' ? '再送中…' : '確認コードを再送'}</button
      >
      <button
        type="button"
        class="link"
        disabled={!!pending}
        onclick={() => {
          challengeId = ''
          code = ''
          message = ''
          sent = ''
        }}>入力内容を変更する</button
      >
    {/if}
  </form>
  {#if invite}<a href="/partner" class="text-link">登録済みの方はログイン</a>{/if}
</section>

<style>
  .sign-in {
    width: min(100%, 31rem);
    margin: clamp(1.75rem, 7vw, 5rem) auto;
    padding: clamp(1.1rem, 5vw, 2.5rem);
    overflow-wrap: anywhere;
  }
  h1 {
    font-size: var(--heading-md);
    margin-bottom: 1.4rem;
  }
  form,
  label {
    display: grid;
    gap: 1rem;
  }
  label {
    gap: 0.5rem;
    font-weight: 600;
    min-width: 0;
  }
  label span {
    font-weight: 400;
    line-height: 1.7;
  }
  input {
    min-width: 0;
    width: 100%;
    background: white;
    border: 1px solid #97848b;
    border-radius: 8px;
    padding: 0.8rem;
  }
  input.code {
    letter-spacing: 0.35em;
    font-size: 1.35rem;
    font-variant-numeric: tabular-nums;
  }
  .link {
    min-height: 44px;
    cursor: pointer;
    text-decoration: underline;
    color: var(--accent);
  }
  a {
    display: inline-block;
    margin-top: 1.25rem;
  }
</style>
