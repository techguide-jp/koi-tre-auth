<script lang="ts">
  import type { PracticeAnalysis } from '$lib/practice'
  import { suggestedTurn } from '$lib/reply-comparison'
  export let analysis: PracticeAnalysis | undefined
  export let edit: ((turn: number) => void) | undefined = undefined
  export let disabled = false
  $: item = suggestedTurn(analysis)
</script>

{#if item}
  {@const keep = item.rewrite.trim() === item.quote.trim()}
  {@const other = item.alternative}
  <section aria-label="おすすめの返し方" class="comparison">
    <p class="eyebrow">{item.turn}回目の返答</p>
    <h3>{keep ? 'この言葉、いいですね' : 'こんな返し方もおすすめ'}</h3>
    <div class="original">
      <span>あなたのひと言</span>
      <blockquote>「{item.quote}」</blockquote>
    </div>
    <div class="examples">
      <div>
        {#if keep}<strong>そのままでOK</strong>
        {:else}<strong>{item.rewritePurpose || '言い換え例'}</strong>
          <blockquote>「{item.rewrite}」</blockquote>{/if}
        <p>{item.reason}</p>
      </div>
      {#if other && other.rewrite.trim() !== item.quote.trim() && other.rewrite.trim() !== item.rewrite.trim()}
        <div>
          <strong>{other.purpose}</strong>
          <blockquote>「{other.rewrite}」</blockquote>
          <p>{other.reason}</p>
        </div>
      {/if}
    </div>
    {#if edit}<button
        class="button secondary"
        type="button"
        disabled={disabled}
        on:click={() => item && edit?.(item.turn)}>自分の言葉で言い直してみる</button
      >{/if}
  </section>
{/if}

<style>
  .comparison {
    margin: 20px 0 26px;
    text-align: left;
    overflow-wrap: anywhere;
    min-width: 0;
    color: var(--ink);
  }
  .eyebrow,
  .original span,
  strong {
    font-size: var(--text-sm);
    color: var(--accent);
    font-weight: 700;
  }
  h3 {
    margin: 0 0 14px;
  }
  .original {
    padding-left: 14px;
    border-left: 3px solid var(--border);
    margin-bottom: 16px;
  }
  .original span {
    color: var(--muted);
  }
  .examples {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
    gap: 12px;
  }
  .examples > div {
    background: var(--olive-soft);
    padding: 16px 18px;
    border-radius: 14px;
  }
  strong {
    color: var(--olive);
  }
  blockquote {
    margin: 5px 0;
    font-size: var(--text-lead);
    line-height: 1.75;
    white-space: pre-wrap;
  }
  .examples p {
    font-size: var(--text-sm);
    margin: 8px 0 0;
  }
  button {
    margin-top: 15px;
    white-space: normal;
  }
</style>
