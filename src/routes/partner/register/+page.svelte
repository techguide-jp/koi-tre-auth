<script lang="ts">
  import { onMount } from 'svelte'
  import { goto } from '$app/navigation'
  import PartnerSignIn from '$lib/components/referrals/PartnerSignIn.svelte'
  let invite = $state<string | null>(null)
  onMount(() => {
    invite = location.hash.slice(1)
    void goto('/partner/register', { shallow: true, replace: true })
  })
</script>

<svelte:head
  ><title>紹介元の登録 | Koi-Tre</title><meta name="referrer" content="no-referrer" /></svelte:head
>
{#if invite === null}<p role="status">登録用URLを確認しています…</p>
{:else if /^[a-f0-9]{64}$/.test(invite)}
  <PartnerSignIn invite={invite} />
{:else}
  <section class="notice">
    <h1>登録用URLをご確認ください</h1>
    <p>運営から届いたURLを省略せずに開いてください。</p>
    <a href="/partner">登録済みの方はログイン</a>
  </section>
{/if}
