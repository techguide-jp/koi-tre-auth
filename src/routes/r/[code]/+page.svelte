<script lang="ts">
  import { onMount } from 'svelte'
  import { goto } from '$app/navigation'
  import { get } from 'svelte/store'
  import { authReady, user, authenticatedFetch } from '$lib/stores'
  import { canMeasureReferral, trackEvent } from '$lib/analytics'
  import { referralCta, referralDescription, referralTitle, referralUrl } from '$lib/referral'
  import { SHARE_IMAGE } from '$lib/seo'
  import PlusOffer from '$lib/components/referrals/PlusOffer.svelte'
  import { PLUS_PRICE } from '$lib/billing'
  import ReferralWalkthrough from '$lib/components/referrals/ReferralWalkthrough.svelte'
  import type { PageProps } from './$types'
  let { data }: PageProps = $props()
  const title = $derived(data.offer ? 'Plusが1か月無料（' + PLUS_PRICE + '円相当）' : referralTitle)
  let moving = $state('')
  let mounted = $state(false)
  let authChecked: Promise<void>
  let task: Promise<void> | null = null
  let taskCode = ''
  let alive = true
  function record() {
    const code = data.partner.code
    if ((task && taskCode === code) || !get(authReady) || document.visibilityState !== 'visible')
      return task
    const previous = task
    taskCode = code
    task = (async () => {
      await previous
      if (!(await canMeasureReferral()) || !alive) return
      if (data.partner.code !== code) return
      try {
        const init = {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-koi-measurement': 'external' },
          body: JSON.stringify({ code, requestId: crypto.randomUUID() }),
          signal: AbortSignal.timeout(2000)
        }
        const response = get(user)
          ? await authenticatedFetch('/api/referrals/visits', init)
          : await fetch('/api/referrals/visits', { ...init, credentials: 'same-origin' })
        if (response.ok) {
          const result = await response.json()
          if (result.accepted)
            trackEvent('referral_visit', { referral_partner_id: result.partnerId })
        }
      } catch {
        /* 紹介記録の失敗で、体験への入口を閉じない。 */
      }
    })()
    return task
  }
  onMount(() => {
    mounted = true
    alive = true
    let unsubscribe: () => void
    authChecked = new Promise((resolve) => {
      unsubscribe = authReady.subscribe((value) => {
        if (value) {
          resolve()
          void record()
        }
      })
    })
    const visible = () => void record()
    document.addEventListener('visibilitychange', visible)
    return () => {
      alive = false
      unsubscribe()
      document.removeEventListener('visibilitychange', visible)
    }
  })
  $effect(() => {
    if (mounted) {
      data.partner.code
      void record()
    }
  })
  async function follow(event: MouseEvent, target: string) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)
      return
    event.preventDefault()
    if (moving) return
    moving = target
    try {
      // 表示直後のタップでも紹介を引き継ぐ。認証や計測の遅延で体験を止めない。
      await Promise.race([
        authChecked.then(record),
        new Promise((resolve) => setTimeout(resolve, 2200))
      ])
      if (alive) await goto(target)
    } finally {
      moving = ''
    }
  }
</script>

<svelte:head>
  <title>{title} | Koi-Tre</title>
  <meta name="description" content={referralDescription} />
  <meta property="og:locale" content="ja_JP" />
  <meta property="og:site_name" content="Koi-Tre（コイトレ）" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content={title + ' | Koi-Tre'} />
  <meta
    property="og:description"
    content={data.partner.publicName + 'からのご紹介。' + referralDescription}
  />
  <meta property="og:url" content={referralUrl(data.partner.code)} />
  <meta property="og:image" content={SHARE_IMAGE} />
  <meta property="og:image:alt" content="カフェで穏やかに会話する二人のイラスト" />
  <meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{#snippet trial()}
  <div class="trial">
    <a
      href="/try"
      class="button primary"
      aria-disabled={!!moving}
      onclick={(event) => follow(event, '/try')}
    >
      {moving === '/try' ? '体験を準備しています…' : referralCta}
      <svg
        width="28"
        height="20"
        viewBox="0 0 28 20"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        aria-hidden="true"
      >
        <path d="M1 10h25m-8-8 8 8-8 8"></path>
      </svg>
    </a>
    <p>登録不要・プロフィール入力なしで1往復</p>
  </div>
{/snippet}

<div class="referral-landing">
  <section class="hero" class:has-offer={data.offer} aria-labelledby="hero-title">
    <div class="headline">
      <p class="source">
        <svg
          width="27"
          height="22"
          viewBox="0 0 28 22"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          aria-hidden="true"
        >
          <rect x="1" y="1.5" width="26" height="19" rx="1"></rect>
          <path d="m1.5 2 12.5 11L26.5 2M1.5 20l10-9m15 9-10-9"></path>
        </svg>
        <span>{data.partner.publicName}からのご紹介</span>
      </p>
      {#if data.offer}
        <h1 id="hero-title">Plusが<span>1か月無料</span></h1>
        {#key JSON.stringify([data.partner.code, data.partner.publicName, $user?.uid])}
          <PlusOffer
            code={data.partner.code}
            publicName={data.partner.publicName}
            moving={moving}
            follow={follow}
          />
        {/key}
      {:else}
        <h1 id="hero-title">
          会う日の前に、<br /><span
            >会話の<em
              >予行練習<svg viewBox="0 0 224 16" preserveAspectRatio="none" aria-hidden="true">
                <path d="M1 12Q83 -6 223 12Q102 2 3 16Z" fill="#ebb16f"></path>
                <path
                  d="M3 10Q90 -4 218 12M5 15Q102 1 209 12"
                  fill="none"
                  stroke="#e7aa61"
                  opacity=".65"
                ></path>
              </svg></em
            >。</span
          >
        </h1>
      {/if}
    </div>
    <img
      class="scene"
      src="/images/cafe-conversation.jpg"
      width="1448"
      height="1086"
      fetchpriority="high"
      alt="木漏れ日の入るカフェで向かい合って話す二人"
    />
    <p class="lead">
      初対面で、何を話そう？<br />
      AIとひと言ずつやりとりして、<br />
      会話を続けるヒントを見つけましょう。
    </p>
    {@render trial()}
  </section>

  {#if data.partner.message}
    <aside class="letter">
      <p>{data.partner.message}</p>
      <p>{data.partner.publicName}より</p>
    </aside>
  {/if}

  <section id="steps" aria-labelledby="steps-heading">
    <h2 id="steps-heading">無料体験の流れ</h2>
    <ReferralWalkthrough />
    <a
      class="topics"
      href="/topics"
      aria-disabled={!!moving}
      onclick={(event) => follow(event, '/topics')}
    >
      <svg
        width="32"
        height="26"
        viewBox="0 0 32 26"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        aria-hidden="true"
      >
        <path d="M16 6Q10 1 1 3v18q9-2 15 3 6-5 15-3V3Q22 1 16 6v18" stroke-linejoin="round"></path>
      </svg>
      <span>会話ネタ帳を無料で読む <span aria-hidden="true">→</span></span>
    </a>
  </section>

  <section id="faq" aria-labelledby="faq-heading">
    <h2 id="faq-heading">よくある質問</h2>
    <details open>
      <summary>無料でどこまで試せますか？</summary>
      <p>
        登録なしで、AIとの1往復と振り返りを無料で試せます。続けて練習するにはGoogleログインが必要です。利用できる回数は<a
          href="/pricing">料金と遊べる範囲</a
        >で確認できます。
      </p>
    </details>
    <details>
      <summary>何を話せばいいか分からなくても大丈夫？</summary>
      <p>
        相手のAIから話しかけてくれるので、短い返事から始められます。話題に迷ったときは、<a
          href="/guides">場面ごとの会話ガイド</a
        >も参考にしてください。
      </p>
    </details>
    <details>
      <summary>紹介した人に会話の内容は伝わりますか？</summary>
      <p>
        いいえ。{#if data.offer}特典を受け取った場合に限り、同意したニックネーム・受取日・特典の状態を紹介元に共有します。{/if}紹介元ごとにページの表示や体験の利用件数を集計しますが、紹介元へのレポートに会話の本文や個人別の評価は含まれません。
      </p>
    </details>
    <details>
      <summary>入力した内容はどう扱われますか？</summary>
      <p>
        入力内容はAIに送信し、体験の再開や振り返りのために保存します。実名や連絡先、実際のお相手が特定できる情報は入力しないでください。詳しくは<a
          href="/about#data">会話とデータの扱い</a
        >をご覧ください。
      </p>
    </details>
    {@render trial()}
  </section>
</div>

<style>
  .referral-landing {
    --rose: #a3495f;
    --rule: #e2bcc5;
    --blush: #f8edec;
    min-width: 0;
  }
  .hero {
    display: grid;
    grid-template-columns: minmax(0, 40fr) minmax(0, 60fr);
    align-items: center;
    padding: 0.65rem 0;
  }
  .headline {
    align-self: end;
    container-type: inline-size;
    width: 100%;
    position: relative;
    z-index: 1;
  }
  .has-offer .headline {
    align-self: center;
  }
  .has-offer h1 {
    font-size: min(10.4cqi, 3.4rem);
    letter-spacing: 0;
  }
  .has-offer .trial .button {
    color: var(--accent);
    background: var(--surface);
    border: 1px solid var(--accent);
    font-size: 1rem;
    min-height: 3rem;
  }
  .has-offer .trial .button:hover {
    background: var(--accent-soft);
  }
  @media (min-width: 701px) {
    .has-offer {
      grid-template-columns: minmax(0, 46fr) minmax(0, 54fr);
      column-gap: 1.2rem;
      padding-bottom: 2rem;
    }
    .has-offer .headline {
      grid-area: 1 / 1 / 4 / 2;
    }
    .has-offer .scene {
      grid-area: 1 / 2 / 2 / 3;
      align-self: end;
    }
    .has-offer .lead,
    .has-offer .trial {
      justify-self: center;
      text-align: center;
    }
    .has-offer .lead {
      margin: 0.6rem auto 1rem;
    }
    .has-offer .trial {
      max-width: 24rem;
    }
  }
  .source {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: clamp(0.94rem, 1.45vw, 1.25rem);
    margin: 1rem 0 1.1rem;
    overflow-wrap: anywhere;
    line-height: 1.6;
  }
  .source svg {
    flex: none;
    color: var(--rose);
  }
  h1 {
    font-size: min(12.25cqi, 4rem);
    white-space: nowrap;
    line-height: 1.38;
    letter-spacing: 0.02em;
    font-weight: 700;
  }
  h1 > span {
    color: var(--rose);
  }
  em {
    display: inline-block;
    position: relative;
    font-style: normal;
  }
  em svg {
    position: absolute;
    left: -2%;
    width: 106%;
    height: 0.28em;
    bottom: -0.04em;
    z-index: -1;
  }
  .scene {
    grid-area: 1 / 2 / 4 / 3;
    width: 100%;
    aspect-ratio: 1.45;
    object-fit: cover;
    mask-image:
      linear-gradient(to right, transparent, black 5%, black 96%, transparent),
      linear-gradient(transparent, black 6%, black 94%, transparent);
    mask-composite: intersect;
  }
  .lead {
    font-size: clamp(0.96rem, 1.45vw, 1.25rem);
    margin: 1.55rem 0 1.35rem;
    letter-spacing: 0.02em;
    line-height: 1.72;
  }
  .trial {
    align-self: start;
    text-align: center;
    width: 87%;
    margin-bottom: 0.9rem;
  }
  .trial .button {
    width: 100%;
    min-height: clamp(3.65rem, 4.5vw, 4.25rem);
    border-radius: 3rem;
    font-size: clamp(1rem, 1.7vw, 1.5rem);
    letter-spacing: 0.05em;
    background: var(--rose);
    padding-inline: 0.65rem;
    gap: 1.25rem;
  }
  .trial .button:hover {
    background: var(--accent-hover);
  }
  .trial p {
    font-size: clamp(var(--text-xs), 1.1vw, 0.94rem);
    color: var(--muted);
    margin-top: 0.45rem;
    letter-spacing: 0.03em;
  }
  a[aria-disabled='true'] {
    opacity: 0.72;
    pointer-events: none;
  }
  .letter {
    max-width: 44rem;
    margin: 0 auto 2.5rem;
    padding: 0.25rem 1.4rem;
    border-left: 2px solid var(--rule);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .letter p + p {
    color: var(--accent);
    font-size: var(--text-sm);
    margin-top: 0.5rem;
    text-align: right;
  }
  h2 {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1.8rem;
    letter-spacing: 0.06em;
    font-size: clamp(1.55rem, 3vw, 2.5rem);
    font-weight: 700;
    margin-bottom: 1.5rem;
  }
  h2::before,
  h2::after {
    content: '';
    width: min(5rem, 10vw);
    height: 1px;
    background: var(--rose);
  }
  #steps {
    padding: 1.2rem 0;
    background: var(--blush);
    box-shadow: 0 0 0 100vmax var(--blush);
    clip-path: inset(0 -100vmax);
  }
  .topics {
    display: flex;
    align-items: center;
    justify-content: center;
    width: fit-content;
    gap: 0.85rem;
    margin: 1.6rem auto 0;
    padding: 0.5rem;
    font-family: var(--font-editorial);
    font-weight: 700;
    font-size: clamp(1rem, 2vw, 1.25rem);
    text-decoration: underline;
    text-underline-offset: 0.36em;
  }
  .topics:hover {
    color: var(--accent-hover);
  }
  #faq {
    width: min(100%, 65rem);
    margin-inline: auto;
    padding: 2.5rem 0 0.5rem;
  }
  #faq h2 {
    margin-bottom: 0.55rem;
  }
  details {
    border-bottom: 1px solid var(--rule);
  }
  summary {
    display: grid;
    text-wrap: balance;
    grid-template-columns: 2.8rem 1fr 1.2rem;
    align-items: center;
    gap: 1.2rem;
    padding: 1.05rem 0.75rem;
    list-style: none;
    font: 600 clamp(1.04rem, 1.75vw, 1.45rem)/1.6 var(--font-editorial);
    cursor: pointer;
  }
  summary:hover {
    color: var(--accent);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary::before {
    content: 'Q';
    font:
      1.9rem/1 Georgia,
      serif;
    color: var(--rose);
    border-right: 1px solid var(--rule);
  }
  summary::after {
    content: '';
    width: 100%;
    aspect-ratio: 1;
    background:
      linear-gradient(var(--rose) 0 0) center/100% 2px no-repeat,
      linear-gradient(var(--rose) 0 0) center/2px 100% no-repeat;
  }
  details[open] summary::after {
    background-size:
      100% 2px,
      0 0;
  }
  details p {
    padding: 0 1.25rem 1.65rem 4.75rem;
    line-height: 2;
  }
  details a {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  #faq .trial {
    width: min(30rem, 100%);
    margin: 2.4rem auto 0;
  }
  @media (min-width: 701px) and (max-width: 960px) {
    .hero {
      grid-template-columns: 45% 55%;
    }
    .trial {
      width: 96%;
    }
    .trial .button {
      gap: 0.55rem;
    }
  }
  @media (max-width: 700px) {
    .hero {
      display: flex;
      flex-direction: column;
      text-align: center;
      padding: 1.2rem 0 1.8rem;
    }
    .headline,
    .trial {
      align-self: center;
    }
    .source {
      justify-content: center;
      gap: 0.55rem;
      font-size: var(--text-sm);
      margin: 0 0 0.55rem;
    }
    .source svg {
      width: 1.3rem;
    }
    h1 {
      font-size: min(11cqi, 2.75rem);
    }
    .scene {
      width: min(100%, 26rem);
      margin-top: 0.8rem;
      aspect-ratio: 1.65;
      object-position: center 40%;
    }
    .lead {
      font-size: clamp(0.88rem, 4.1vw, 1rem);
      margin: 0.75rem 0 1rem;
    }
    .trial {
      width: min(100%, 23rem);
      margin-bottom: 0;
    }
    .trial .button {
      min-height: 3.4rem;
      font-size: 1.05rem;
      gap: 0.8rem;
    }
    .trial p {
      letter-spacing: 0;
    }
    h2 {
      gap: 1rem;
    }
    summary {
      grid-template-columns: 1.9rem 1fr 1rem;
      gap: 0.7rem;
      padding-inline: 0;
      font-size: 1rem;
    }
    summary::before {
      font-size: 1.35rem;
    }
    details p {
      padding: 0 0.25rem 1.25rem 2.6rem;
      font-size: 0.93rem;
    }
  }
</style>
