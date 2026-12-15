<script lang="ts">
  import { auth } from '$lib/firebaseConfig'
  import { signOut } from 'firebase/auth'
  import { user } from '$lib/stores'
  import AnnouncementBell from '$lib/components/AnnouncementBell.svelte'
  export let canAdmin = false
  export let invitation = false
  export let partner = false
  let pending = false
  let message = ''
  async function logout() {
    if (!auth || pending) return
    pending = true
    message = ''
    try {
      await signOut(auth)
    } catch {
      message = 'ログアウトできませんでした。もう一度お試しください。'
    } finally {
      pending = false
    }
  }
</script>

<header class:invitation={invitation}>
  <a class="brand" href="/" aria-label="Koi-Tre コイトレ ホーム"
    ><svg class="brand-mark" viewBox="0 0 36 36" fill="none" aria-hidden="true"
      ><path
        d="M7 6h20a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H17l-8 5v-5H7a5 5 0 0 1-5-5V11a5 5 0 0 1 5-5Z"
        stroke="currentColor"
        stroke-width="1.8"
      ></path><path
        d="M11 13v9m0-3 7-6m-6 5 7 5"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
      ></path><circle cx="25" cy="22" r="1.2" fill="currentColor"></circle></svg
    ><span class="brand-name">Koi-Tre<span class="brand-kana">コイトレ</span></span></a
  >
  {#if partner}
    <nav aria-label="紹介元メニュー"><a href="/contact">お問い合わせ</a></nav>
  {:else if invitation}
    <nav aria-label="紹介ページ">
      <a href="#steps">体験の流れ</a>
      <a href="#faq">よくある質問</a>
    </nav>
  {:else}
    <nav aria-label="メインメニュー">
      {#if $user && canAdmin}<a class="admin-link" href="/admin">管理者モード</a>{/if}
      <a class="topics-link" href="/topics">会話ネタ帳</a>
      {#if $user}<a class="album-link" href="/memories">アルバム</a><a href="/account">マイページ</a
        >{:else}<a class="try-link" href="/try">会話を体験</a>{/if}<a href="/pricing">料金</a><a
        class="contact-link"
        href="/about">使い方</a
      >{#if $user}<button class="logout" disabled={pending} aria-busy={pending} on:click={logout}
          >{pending ? 'ログアウト中…' : 'ログアウト'}</button
        >{:else}<a class="login-link" href="/login">ログイン<span aria-hidden="true"> →</span></a
        >{/if}
    </nav>
    <AnnouncementBell />
  {/if}
</header>
{#if message}<p class="error" role="alert">{message}</p>{/if}

<style>
  header {
    --header-padding-inline: 2rem;
    max-width: 72rem;
    margin: 0 auto;
    width: 100%;
    padding: 1.45rem var(--header-padding-inline);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    border-bottom: 1px solid var(--border);
  }
  .invitation {
    max-width: var(--referral-width);
    padding-block: 0.85rem;
    border-color: #c9949f;
  }
  .invitation .brand-name {
    letter-spacing: 0.04em;
  }
  .invitation nav {
    gap: clamp(0.75rem, 2.6vw, 2.25rem);
    font-size: clamp(0.8125rem, 1.3vw, 1.08rem);
    font-weight: 500;
  }
  .invitation nav a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    color: var(--ink);
    flex-shrink: 0;
    white-space: nowrap;
  }
  .brand:hover {
    text-decoration: none;
  }
  .brand-mark {
    width: 2.2rem;
    height: 2.2rem;
    color: var(--accent);
  }
  .brand-name {
    font-family: Georgia, serif;
    font-weight: 600;
    font-size: 1.7rem;
    letter-spacing: -0.045em;
    line-height: 1;
  }
  .brand-kana {
    display: block;
    font-family: var(--font-body);
    font-weight: 400;
    font-size: var(--text-xs);
    text-align: center;
    margin-top: 0.45rem;
    letter-spacing: 0.2em;
    color: var(--muted);
  }
  nav {
    display: flex;
    align-items: center;
    gap: 1.3rem;
    font-size: var(--text-sm);
    flex-wrap: wrap;
    justify-content: flex-end;
    margin-left: auto;
  }
  nav a {
    color: var(--ink);
    white-space: nowrap;
  }
  .admin-link {
    color: var(--accent);
    font-weight: 600;
    padding: 0.65rem 0;
  }
  .login-link,
  .logout {
    border: 1px solid #b9beb1;
    padding: 0.65rem 1rem;
    border-radius: 10px;
    background: transparent;
    font-size: var(--text-sm);
    cursor: pointer;
    color: var(--ink);
    white-space: nowrap;
  }
  @media (max-width: 700px) {
    header {
      --header-padding-inline: 1.25rem;
      position: relative;
      padding-block: 1.1rem;
    }
    nav {
      gap: 1rem;
      font-size: var(--text-sm);
    }
    header:has(.admin-link) {
      flex-wrap: wrap;
    }
    nav:has(.admin-link) {
      order: 1;
      width: 100%;
      justify-content: flex-start;
      gap: 0.75rem 1rem;
    }
    .brand-name {
      font-size: 1.4rem;
    }
    .brand-mark {
      width: 1.8rem;
      height: 1.8rem;
    }
    .brand-kana {
      font-size: var(--text-xs);
    }
    .contact-link {
      display: none;
    }
    .topics-link,
    .album-link,
    .try-link {
      display: none;
    }
    .login-link,
    .logout {
      padding: 0.6rem 0.7rem;
      font-size: var(--text-sm);
    }
  }
  @media (max-width: 480px) {
    .topics-link {
      display: none;
    }
    header {
      gap: 0.6rem;
    }
    nav {
      gap: 0.7rem;
    }
    .brand {
      gap: 0.45rem;
    }
  }
  @media (max-width: 360px) {
    .invitation {
      --header-padding-inline: 0.85rem;
    }
    .invitation .brand-name {
      font-size: 1.18rem;
    }
  }
</style>
