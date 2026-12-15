<script lang="ts">
  import { tick } from 'svelte'
  import { getPartnerGoogleToken } from '$lib/firebaseConfig'
  let { invite = '' }: { invite?: string } = $props()
  let publicName = $state(''),
    email = $state(''),
    code = $state(''),
    challengeId = $state('')
  let pending = $state(''),
    message = $state(''),
    sent = $state('')
  let nameInput = $state<HTMLInputElement>()
  let codeInput = $state<HTMLInputElement>()
  let googleMessage = $state('')

  async function googleLogin() {
    if (pending) return
    if (invite && !publicName.trim()) {
      nameInput?.focus()
      nameInput?.reportValidity()
      return
    }
    pending = 'google'
    googleMessage = message = sent = ''
    try {
      const token = await getPartnerGoogleToken()
      const response = await fetch('/api/referrals/partner', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ method: 'google', ...(invite ? { invite, publicName } : {}) }),
        signal: AbortSignal.timeout(15000)
      })
      if (response.ok) {
        location.replace('/partner')
        return
      }
      const data = await response.json()
      googleMessage = data.message || 'Googleでの本人確認に失敗しました。'
    } catch (cause) {
      const reason = cause instanceof Error && 'code' in cause ? cause.code : ''
      if (reason === 'auth/popup-closed-by-user' || reason === 'auth/cancelled-popup-request')
        googleMessage = 'Googleでの本人確認をキャンセルしました。'
      else if (reason === 'auth/popup-blocked')
        googleMessage = 'ポップアップを許可して、もう一度お試しください。'
      else googleMessage = 'Googleでの本人確認ができませんでした。もう一度お試しください。'
    } finally {
      pending = ''
    }
  }

  async function submit(action: 'send' | 'resend' | 'verify') {
    if (pending) return
    pending = action
    googleMessage = ''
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
            pattern={'.*\\S.*'}
            title="紹介ページに表示する名前を入力してください"
            bind:this={nameInput}
            bind:value={publicName}
            disabled={!!pending}
            aria-describedby="publication"
          />
        </label>
        <p id="publication" class="muted small">
          団体名や活動名を入力してください。登録が完了すると、この名前で紹介ページが公開されます。
        </p>
      {:else}
        <p>登録時と同じ方法をお選びください。</p>
      {/if}
      <button
        type="button"
        class="button primary"
        disabled={!!pending}
        aria-busy={pending === 'google'}
        onclick={googleLogin}
      >
        {pending === 'google' ? 'Googleで確認中…' : invite ? 'Googleで登録' : 'Googleでログイン'}
      </button>
      {#if googleMessage}<p class="error" role="alert">{googleMessage}</p>{/if}
      <div class="divider small muted">または</div>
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
    {/if}
    {#if message}<p class="error" role="alert">{message}</p>{/if}
    {#if sent}<p class="notice" role="status">{sent}</p>{/if}
    <button
      class="button"
      class:primary={!!challengeId}
      class:secondary={!challengeId}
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
  {#if invite}
    {#if !challengeId}
      <p class="hint muted small">
        次回も同じ方法でログインします。<br />メールアドレスは公開されません。
      </p>
    {/if}
    <a href="/partner" class="text-link">登録済みの方はログイン</a>
  {/if}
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
  #publication {
    margin-top: -0.5rem;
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
  .divider {
    display: flex;
    align-items: center;
    gap: 1rem;
  }
  .divider::before,
  .divider::after {
    content: '';
    height: 1px;
    background: var(--border);
    flex: 1;
  }
  .hint {
    margin-top: 1rem;
    line-height: 1.7;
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
