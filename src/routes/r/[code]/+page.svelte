<script lang="ts">
  import { onMount } from 'svelte'
  import { goto } from '$app/navigation'
  import { get } from 'svelte/store'
  import { authReady, user, authenticatedFetch } from '$lib/stores'
  import { canMeasureReferral, trackEvent } from '$lib/analytics'
  import type { PageProps } from './$types'
  let { data }: PageProps = $props()
  let moving = $state('')
  let mounted = $state(false)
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
      const init = {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-koi-measurement': 'external' },
        body: JSON.stringify({ code, requestId: crypto.randomUUID() }),
        signal: AbortSignal.timeout(2000)
      }
      try {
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
    const unsubscribe = authReady.subscribe((value) => {
      if (value) void record()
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
      await record()
      await goto(target)
    } finally {
      moving = ''
    }
  }
</script>

<svelte:head
  ><title>紹介から始める会話体験 | Koi-Tre</title><meta
    name="description"
    content="会う前に、会話をひとつ試す。登録不要でAIとの1往復と振り返りを体験できます。"
  /><meta property="og:title" content="会う前に、会話をひとつ試す | Koi-Tre" /><meta
    property="og:description"
    content="登録不要で、AIとの1往復と振り返り。会話ネタ帳も無料で読めます。"
  /><meta property="og:type" content="website" /></svelte:head
>
<div class="referral-landing">
  <p class="source">{data.partner.publicName}からのご紹介</p>
  <div class="hero">
    <div>
      <p class="eyebrow">会う日の前に、小さな準備を。</p>
      <h1>会う前に、<br />会話をひとつ試す。</h1>
      <p class="lead">何を話すか迷う日も、<br />自分の言葉で、少しずつ。</p>
      {#if data.partner.message}<p class="partner-message">{data.partner.message}</p>{/if}
      <div class="cta">
        <a
          href="/try"
          class="button primary"
          aria-disabled={!!moving}
          onclick={(event) => follow(event, '/try')}
          >{moving === '/try' ? '体験を準備しています…' : '登録せずに1往復を体験する →'}</a
        ><span>無料・プロフィール入力不要</span>
      </div>
    </div>
    <div class="sample">
      <p class="sample-title">たとえば、こんなひと言から。</p>
      <div class="bubble partner">お休みの日は、どんなふうに過ごしていますか？</div>
      <div class="bubble self">最近は散歩が楽しみです。歩くときは目的地を決めますか？</div>
      <p class="sample-note">自分の話を少し添えて、相手の言葉を待ってみる。</p>
      <p class="fiction">会話例は架空のやり取りです。</p>
    </div>
  </div>
  <div class="steps">
    <div>
      <span>01</span>
      <h2>話したい相手を選ぶ</h2>
      <p>男性・女性のAIキャラクターから選べます。ご自身の性別登録は不要です。</p>
    </div>
    <div>
      <span>02</span>
      <h2>自分の言葉で1回返す</h2>
      <p>短い返事でも大丈夫。まずは、今思いつくひと言から。</p>
    </div>
    <div>
      <span>03</span>
      <h2>ヒントを持ち帰る</h2>
      <p>相手の返事と、あなたの言葉への振り返りが届きます。</p>
    </div>
  </div>
  <section class="reading">
    <div>
      <p class="eyebrow">読むところから始めたい方へ</p>
      <h2>次のひと言が見つかる、会話ネタ帳。</h2>
      <p>初対面や沈黙したときの聞き方と返し方。18の話題を登録なしで読めます。</p>
    </div>
    <a class="button secondary" href="/topics" onclick={(event) => follow(event, '/topics')}
      >無料の会話ネタ帳へ →</a
    >
  </section>
  <section class="notes">
    <h2>安心して試すために</h2>
    <p>
      お相手はAIです。実名・連絡先や、実際のお相手を特定できる情報は入力しないでください。返答はAIに送信し、体験の再開と振り返りのために保存します。
    </p>
    <p>
      継続する通常練習にはGoogleログインが必要です。利用枠・有料プランは<a href="/pricing"
        >料金と遊べる範囲</a
      >で確認できます。
    </p>
    <p>
      紹介元ごとの利用状況を集計します。紹介元向けのレポートに会話本文や個人別の評価は含みません。詳しくは<a
        href="/about#data">会話とデータの扱い</a
      >をご覧ください。
    </p>
    <a href="/guides">場面ごとの会話ガイドを読む →</a>
  </section>
</div>

<style>
  .referral-landing {
    width: 100%;
    padding: 32px 0 60px;
    color: var(--ink);
  }
  .source {
    font-size: var(--text-sm);
    color: var(--accent);
    border-left: 3px solid var(--accent);
    padding: 8px 16px;
    margin-bottom: 32px;
    overflow-wrap: anywhere;
  }
  .hero {
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    align-items: center;
    gap: 48px;
    padding: 20px 0 48px;
  }
  h1 {
    font-family: 'Shippori Mincho', serif;
    font-size: clamp(2.3rem, 5vw, 3.6rem);
    line-height: 1.65;
    letter-spacing: 0.04em;
    margin: 12px 0 24px;
  }
  .lead {
    font-size: 1.12rem;
    line-height: 2;
  }
  .partner-message {
    white-space: pre-wrap;
    line-height: 1.9;
    overflow-wrap: anywhere;
    margin-top: 24px;
  }
  .cta {
    margin-top: 28px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
  .cta span {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .sample {
    border: 1px solid var(--border);
    border-radius: 24px;
    background: #efeee4;
    padding: 28px 24px;
  }
  .sample-title {
    font-size: var(--text-sm);
    color: var(--muted);
    margin: 0 0 24px;
  }
  .bubble {
    font-size: var(--text-sm);
    line-height: 1.9;
    border-radius: 14px;
    padding: 16px 18px;
    box-shadow: 0 2px 10px #00000004;
  }
  .partner {
    background: #fffdf9;
    margin-right: 25px;
  }
  .self {
    background: #e1e8d9;
    margin: 18px 0 0 25px;
  }
  .sample-note {
    font-size: var(--text-sm);
    line-height: 1.9;
    margin: 24px 0 10px;
  }
  .fiction {
    font-size: 0.75rem;
    color: var(--muted);
  }
  .steps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 28px;
    border-top: 1px solid var(--border);
    padding: 32px 0;
  }
  .steps span {
    color: var(--accent);
    font-size: 0.85rem;
    letter-spacing: 0.1em;
  }
  h2 {
    font-size: 1.15rem;
    line-height: 1.7;
  }
  .steps p,
  .reading p,
  .notes p {
    font-size: var(--text-sm);
    line-height: 1.9;
    color: var(--muted);
  }
  .reading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    background: #f1eee4;
    border-radius: 16px;
    padding: 28px;
    margin: 24px 0 40px;
  }
  .notes {
    max-width: 50rem;
    margin: 0 auto;
    border-top: 1px solid var(--border);
    padding-top: 24px;
  }
  .notes h2 {
    font-size: var(--text-base);
  }
  .button[aria-disabled='true'] {
    opacity: 0.7;
    pointer-events: none;
  }
  @media (max-width: 700px) {
    .hero {
      grid-template-columns: 1fr;
      gap: 28px;
      padding-top: 0;
    }
    .sample {
      padding: 24px;
    }
    .steps {
      grid-template-columns: 1fr;
      gap: 20px;
    }
    .steps h2 {
      margin: 6px 0;
    }
    .steps p {
      margin: 0;
    }
    .reading {
      flex-direction: column;
      align-items: stretch;
      padding: 22px;
    }
    .source {
      margin-bottom: 16px;
    }
    .cta .button {
      width: 100%;
      box-sizing: border-box;
      text-align: center;
    }
  }
</style>
