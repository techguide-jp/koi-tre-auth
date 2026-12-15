<script lang="ts">
  import { authenticatedFetch, user } from '$lib/stores'
  import type { ReferralInvitation } from '$lib/referral'
  import CopyButton from '$lib/components/CopyButton.svelte'
  let {
    id,
    expiresAt,
    disabled = false,
    onissued
  }: {
    id?: string
    expiresAt?: string | null
    disabled?: boolean
    onissued?: () => void
  } = $props()
  let name = $state(''),
    pending = $state(false),
    message = $state('')
  let invitation = $state<ReferralInvitation | null>(null)
  const issued = $derived(!!expiresAt || !!invitation)
  async function issue(event: SubmitEvent) {
    event.preventDefault()
    if (pending || disabled || !$user) return
    const uid = $user.uid
    pending = true
    message = ''
    try {
      const response = await authenticatedFetch('/api/admin/referrals/invitations', {
        method: 'POST',
        body: JSON.stringify(id ? { id } : { name })
      })
      const result: ReferralInvitation = await response.json()
      if ($user?.uid === uid) {
        invitation = result
        name = ''
        onissued?.()
      }
    } catch (cause) {
      if ($user?.uid === uid)
        message = cause instanceof Error ? cause.message : '仮発行できませんでした。'
    } finally {
      pending = false
    }
  }
</script>

<section class="ops-panel">
  <h2>{id ? '紹介元本人の登録' : '紹介元を仮発行する'}</h2>
  <p class="ops-muted">
    登録用URLは紹介元ご本人だけにお渡しください。ご本人が表示名を入力し、Googleまたはメールで登録すると、紹介ページが公開されます。
  </p>
  {#if !invitation || id}
    {#if id && issued}<p class="caution">
        再発行すると、前の登録用URLと確認コードは使えなくなります。
      </p>{/if}
    <form onsubmit={issue} class="ops-controls">
      {#if !id}<label
          >管理名<input
            bind:value={name}
            required
            maxlength="100"
            placeholder="社内で区別する名前"
            disabled={pending}
          /></label
        >{/if}
      <button class="button primary" disabled={pending || disabled} aria-busy={pending}
        >{pending ? '発行中…' : issued ? '登録用URLを再発行' : '登録用URLを仮発行'}</button
      >
    </form>
  {/if}
  {#if message}<p class="error" role="alert">{message}</p>{/if}
  {#if invitation}
    <div class="issued">
      <p role="status">
        登録用URLを発行しました。{new Date(invitation.expiresAt).toLocaleString('ja-JP', {
          timeZone: 'Asia/Tokyo'
        })}（日本時間）まで有効です。
      </p>
      <label>本人登録用URL（配布禁止）<input readonly value={invitation.url} /></label>
      <CopyButton text={invitation.url} label="登録用URLをコピー" />
      <p class="ops-muted">
        このURLはここでのみ表示されます。紛失時は紹介元の詳細から再発行してください。
      </p>
      {#if !id}<div class="next">
          <a class="text-link" href={'/admin/referrals/' + invitation.partnerId}
            >紹介元の詳細を開く</a
          ><button type="button" onclick={() => (invitation = null)}>別の紹介元を仮発行</button>
        </div>{/if}
    </div>
  {:else if expiresAt}
    <p class="ops-muted">
      前回の登録期限は{new Date(expiresAt).toLocaleString('ja-JP', {
        timeZone: 'Asia/Tokyo'
      })}（日本時間）です。
    </p>
  {/if}
</section>

<style>
  .issued {
    margin-top: 1rem;
    border-left: 3px solid var(--accent);
    padding-left: 1rem;
    display: grid;
    gap: 0.6rem;
    overflow-wrap: anywhere;
  }
  .caution {
    font-size: var(--text-sm);
    color: var(--accent);
    margin-top: 0.5rem;
  }
  .next {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 1rem;
  }
  .ops-controls label {
    flex: 1;
    min-width: min(100%, 16rem);
  }
  .ops-controls {
    margin-bottom: 0.5rem;
  }
  .issued label {
    min-width: 0;
  }
</style>
