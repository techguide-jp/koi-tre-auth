<script lang="ts">
  import CharacterPortrait from '$lib/components/adventure/CharacterPortrait.svelte'

  const steps = [
    ['話したい相手を選ぶ', 'AIキャラクターは全部で6人です。'],
    ['ひと言、返してみる', 'AIのひと言に、短く返すだけで大丈夫。'],
    ['会話のヒントを受け取る', '返事と次に使えるアドバイスが届きます。']
  ]
</script>

<div class="walkthrough">
  <ol>
    {#each steps as [title, text], index}
      <li>
        <span aria-hidden="true">0{index + 1}</span>
        <div>
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
      </li>
    {/each}
  </ol>

  <figure>
    <figcaption>会話の一例</figcaption>
    <div class="line">
      <div class="avatar" aria-hidden="true"><CharacterPortrait characterId="yu" /></div>
      <p>
        <span class="visually-hidden">ゆう：</span>はじめまして！<br />コーヒー、いい香りですね。
      </p>
    </div>
    <div class="line self">
      <p>
        <span class="visually-hidden">あなた：</span>私、カフェ巡りが好きなんです。<br
        />よく行くお店はありますか？
      </p>
    </div>
    <div class="line">
      <div class="avatar" aria-hidden="true">
        <CharacterPortrait characterId="yu" emotion="smile" />
      </div>
      <p>
        <span class="visually-hidden">ゆう：</span
        >駅の近くに、本がたくさんあるお店があって。つい長居しちゃうんです。
      </p>
    </div>
    <div class="hint">
      <strong>
        <svg
          width="22"
          height="24"
          viewBox="0 0 22 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          aria-hidden="true"
        >
          <path
            d="M9 5Q10 13 17 14Q10 15 9 23Q8 15 1 14Q8 13 9 5ZM17 1Q17 6 21 6Q17 7 17 11Q16 7 13 6Q16 6 17 1Z"
          ></path>
        </svg>
        会話のヒント
      </strong>
      <p>
        自分の好きなことを添えたので、相手も話しやすくなりました。次は「どんな本が置いてあるんですか？」と聞いてみましょう。
      </p>
    </div>
  </figure>
</div>

<style>
  .walkthrough {
    display: grid;
    grid-template-columns: 45% 55%;
    padding: 0 2rem;
    font-size: clamp(var(--text-sm), 1.13vw, var(--text-base));
  }
  ol {
    display: flex;
    flex-direction: column;
    gap: 2rem;
    padding: 0.25rem 2.4rem 1rem 0;
    border-right: 1px solid var(--rule);
  }
  li {
    display: flex;
    flex: 1;
    gap: 1.15rem;
    position: relative;
  }
  li p {
    text-wrap: balance;
  }
  li:not(:last-child)::before {
    content: '';
    position: absolute;
    left: 1.3rem;
    top: 2.6rem;
    bottom: -1.85rem;
    border-left: 2px dotted var(--rule);
  }
  li span {
    flex: none;
    width: 2.6rem;
    height: 2.6rem;
    border-radius: 50%;
    background: var(--rose);
    color: white;
    text-align: center;
    font:
      1.25rem/2.6rem Georgia,
      serif;
  }
  h3 {
    margin: 0.1rem 0 0.3rem;
    font-size: clamp(1.1rem, 1.7vw, 1.4rem);
    font-weight: 700;
  }
  figure {
    position: relative;
    padding-left: 2.5rem;
    display: grid;
    gap: 0.65rem;
  }
  figcaption {
    position: absolute;
    right: 0;
    top: -1.65rem;
    color: var(--muted);
    font-size: var(--text-xs);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 0.85rem;
  }
  .avatar {
    flex: none;
    width: 3.4em;
    height: 3.4em;
    border-radius: 50%;
    overflow: hidden;
    background: #e7dfd2;
  }
  .avatar :global(.portrait) {
    transform: translateY(-6%) scale(1.28);
    transform-origin: top;
  }
  .line p {
    position: relative;
    width: fit-content;
    max-width: min(80%, 23em);
    background: var(--surface);
    border-radius: 1rem;
    padding: 0.57rem 1rem;
    line-height: 1.65;
    box-shadow: 0 2px 8px #5434430a;
  }
  .line p::before {
    content: '';
    position: absolute;
    top: 50%;
    left: -0.4rem;
    width: 0.85rem;
    height: 0.85rem;
    background: inherit;
    transform: translateY(-50%) rotate(45deg);
  }
  .self {
    justify-content: end;
  }
  .self p {
    background: #f3d9dc;
  }
  .self p::before {
    left: auto;
    right: -0.35rem;
  }
  .hint {
    display: flex;
    align-items: center;
    gap: 1rem;
    background: #f1e0e1;
    padding: 0.8rem 1rem;
    border-radius: 0.85rem;
    margin-top: 0.25rem;
  }
  strong {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--accent-hover);
    white-space: nowrap;
  }
  .hint p {
    font-size: max(var(--text-xs), 0.9em);
    line-height: 1.65;
    padding-left: 1rem;
    border-left: 1px solid #d499a6;
  }
  @media (max-width: 960px) {
    .walkthrough {
      padding: 0;
    }
    ol {
      padding-right: 1.4rem;
      justify-content: center;
    }
    figure {
      padding-left: 1.4rem;
    }
    .hint {
      display: block;
    }
    .hint p {
      padding: 0.35rem 0 0;
      border: 0;
    }
  }
  @media (max-width: 760px) {
    .walkthrough {
      grid-template-columns: 100%;
      gap: 1.6rem;
      max-width: 28rem;
      margin-inline: auto;
    }
    ol {
      border-right: 0;
      border-bottom: 1px solid var(--rule);
      padding: 0 0 1.65rem;
    }
    li {
      gap: 0.8rem;
    }
    figure {
      padding: 0 0.4rem 0 0;
    }
    figcaption {
      position: static;
      text-align: center;
      font-size: var(--text-sm);
      color: var(--ink);
      margin-bottom: 0.4rem;
    }
    .avatar {
      width: 2.5rem;
      height: 2.5rem;
    }
    .line p {
      padding: 0.65rem 0.8rem;
    }
  }
</style>
