<script lang="ts">
  import { createEventDispatcher, tick } from 'svelte'
  import {
    characterById,
    type Adventure,
    type AdventureProgress,
    type CharacterId
  } from '$lib/adventure'
  import { initialJourney, type Journey, type JourneyChange } from '$lib/story-journey'
  import { dailyEpisodes } from '$lib/adventure-life'
  import { journeyOptions } from '$lib/journey-options'
  import { authenticatedFetch } from '$lib/stores'
  import CharacterPortrait from './CharacterPortrait.svelte'
  import RelationshipMeter from './RelationshipMeter.svelte'
  export let progress: AdventureProgress
  export let disabled = false
  export let pending = false
  export let startError = ''
  const dispatch = createEventDispatcher<{
    start: Adventure
    saved: Journey
    refresh: void
    free: CharacterId
    busy: boolean
  }>()
  let turns: 3 | 6 = 3
  let dailyId: string | undefined
  let saving = ''
  let starting: CharacterId | null = null
  let error = ''
  let notice = ''
  let alertBox: HTMLParagraphElement
  let heading: HTMLHeadingElement
  $: state = progress.journey ?? initialJourney()
  $: partner = characterById(state.partner)
  $: options = journeyOptions(progress, turns, dailyId)
  $: visible = options.filter((o) => !partner || o.person.id === partner.id)
  $: chosen = partner ? visible[0] : undefined
  $: metCount = options.filter((o) => o.chapter > 1).length
  $: busy = disabled || !!saving || pending

  function start(selection: Adventure) {
    if (busy) return
    error = notice = ''
    starting = selection.characterId
    dispatch('start', selection)
  }
  async function save(change: JourneyChange, key: string, label: string) {
    if (busy) return
    saving = key
    dispatch('busy', true)
    starting = null
    error = notice = ''
    try {
      const response = await authenticatedFetch('/api/me/adventure', {
        method: 'POST',
        body: JSON.stringify({ ...change, revision: state.revision })
      })
      if (change.action === 'reconsider') dailyId = undefined
      dispatch('saved', await response.json())
      notice = label
      await tick()
      if (change.action === 'choose' || change.action === 'reconsider') heading?.focus()
    } catch (e) {
      error = e instanceof Error ? e.message : '選択を保存できませんでした。'
      await tick()
      alertBox?.focus()
    } finally {
      saving = ''
      dispatch('busy', false)
    }
  }
</script>

<section aria-labelledby="journey-title">
  <div class="intro">
    <div>
      <p class="eyebrow">
        {chosen
          ? chosen.chapter === 13
            ? chosen.ending?.kind === 'lovers'
              ? '交際編'
              : '二人のこれから'
            : chosen.chapter === 12
              ? '告白編'
              : '二人の物語'
          : options.some((o) => o.eligible)
            ? '選択編'
            : metCount >= 2
              ? '交流編'
              : '出会い編'}
      </p>
      <h2 tabindex="-1" bind:this={heading} id="journey-title">
        {partner
          ? `${partner.name}との、これから`
          : metCount
            ? '今日は、誰に会う？'
            : '気になる人と、少しずつ。'}
      </h2>
      {#if partner}
        {#if chosen?.chapter === 13}
          <p>
            {chosen.ending?.kind === 'lovers'
              ? 'お互いの気持ちを確かめて、恋人になった二人。'
              : chosen.ending?.kind === 'slow'
                ? '急がず、もう少し時間をかけることにした二人。'
                : '本編をクリアしました。'}
          </p>
          {#if chosen.ending}<a href={`/practice/${chosen.ending.practiceId}`}
              >二人の結末を読み返す →</a
            >{/if}
        {:else}
          <p>
            第12話で、これからの関係を二人で決めます。気持ちを伝えるのも、もう少し待つのも、あなた次第です。
          </p>
        {/if}
        <button
          class="text-link"
          disabled={busy}
          aria-busy={saving === 'reconsider'}
          on:click={() =>
            save(
              { action: 'reconsider' },
              'reconsider',
              '進行と結末を残して、全員の物語に戻りました。'
            )}>{saving === 'reconsider' ? '切り替え中…' : '記録を残して選び直す'}</button
        >
      {:else}
        <p>
          2人以上の第1話をクリアすると、第3話までクリアした人から一人を選べます。迷ったら第11話まで並行して進められます。
        </p>
        <p class="small muted">
          第1話クリア {metCount}人 · 選んだあとも自由練習では全員と話せます。
        </p>
      {/if}
    </div>
    <fieldset disabled={busy}>
      <legend>新しく始める会話</legend>
      {#each [3, 6] as count}
        <label
          ><input
            type="radio"
            bind:group={turns}
            value={count}
            name="story-turns"
          />{count}往復{progress.billing?.adminPlay
            ? '（枠消費なし）'
            : `（${count / 3}枠）`}</label
        >
      {/each}
    </fieldset>
  </div>
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  {#if error}<p class="error" role="alert" tabindex="-1" bind:this={alertBox}>
      {error}
      <button
        class="text-link"
        disabled={busy}
        on:click={() => {
          error = ''
          dispatch('refresh')
        }}>最新の状態を読み込む</button
      >
    </p>{/if}

  {#if chosen?.chapter === 13 && chosen.access === 'available'}
    <label class="daily"
      >二人で話すこと
      <select
        disabled={busy}
        value={chosen.episode.id}
        on:change={(e) => (dailyId = e.currentTarget.value)}
      >
        {#each dailyEpisodes as item}
          <option value={item.id}
            >{item.title}{progress.activeJourneys?.some(
              (a) => a.characterId === chosen?.person.id && a.episodeId === item.id
            )
              ? '（途中）'
              : ''}</option
          >
        {/each}
      </select>
    </label>
  {/if}
  <div class="list">
    {#each visible as option (option.person.id)}
      {@const {
        person,
        episode,
        chapter,
        started,
        access,
        selection,
        invited,
        deferred,
        needChoice,
        affordable
      } = option}
      {@const name = person.name}
      {@const id = person.id}
      {@const loading = pending && starting === id}
      <article class:invited={invited} aria-label={`${name}との物語`}>
        <div class="identity">
          <div class="art"><CharacterPortrait characterId={id} variant="introduction" /></div>
          <div class="info">
            <h3>{name} <span>{person.age}歳</span></h3>
            {#if option.met}
              <RelationshipMeter compact name={name} value={option.current?.affinity ?? 0} />
            {:else}<p class="small muted">まだ出会っていません</p>
              <p>{person.detail}</p>{/if}
          </div>
        </div>
        <div class="letter">
          <p class="eyebrow">{chapter > 12 ? '本編クリア' : `第${chapter}話`} {episode.title}</p>
          {#if invited}<p class="from">{name}からのお誘い</p>
            <blockquote>「{option.letter}」</blockquote>
          {:else if started}<p>途中の会話があります（{started.turns}往復）。</p>
          {:else if needChoice}<p>
              {option.eligible
                ? `${name}を選んで、${chapter === 12 ? '二人の気持ちを確かめましょう。' : '本編の結末を振り返りましょう。'}`
                : 'もう一人の第1話をクリアすると、相手を選べます。'}
            </p>
          {:else if deferred}<p>このお誘いは見送りました。いつでも戻せます。</p>
          {:else if access === 'affinity'}<p>
              必要好感度 {progress.stages?.find((s) => s.episodeId === episode.id)
                ?.requiredAffinity}。自由練習で仲を深めましょう。
            </p>
          {:else if access === 'purchase'}<p>
              第4話からはPlusまたは「{name}」のルートパックで遊べます。
            </p>
          {:else if access === 'plus'}<p>本編のあとの交流はPlusで楽しめます。</p>
          {:else}<p>{episode.subtitle}</p>{/if}
          {#if !needChoice && access === 'available' && !deferred && !started && !affordable}<p
              class="small"
            >
              この会話に使える枠が足りません。
            </p>{/if}
        </div>
        <div class="actions">
          {#if !partner && option.eligible}
            <button
              class="button"
              class:primary={needChoice}
              class:secondary={!needChoice}
              disabled={busy}
              aria-busy={saving === 'choose' + id}
              on:click={() =>
                save(
                  { action: 'choose', characterId: id },
                  'choose' + id,
                  `${name}を選びました。ほかの人との記録も残っています。`
                )}>{saving === 'choose' + id ? '選択を保存中…' : `${name}を選ぶ`}</button
            >
          {/if}
          {#if !needChoice}
            {#if started}<a class="button primary" href={`/practice/${started.practiceId}`}
                >会話を再開 →</a
              >
            {:else if deferred}<button
                class="text-link"
                disabled={busy}
                aria-busy={saving === 'restore' + id}
                on:click={() =>
                  save(
                    { action: 'restore', characterId: id, episodeId: episode.id },
                    'restore' + id,
                    `${name}のお誘いを戻しました。`
                  )}>{saving === 'restore' + id ? '戻しています…' : 'お誘いを戻す'}</button
              >
            {:else if access === 'available'}
              <button
                class="button primary"
                disabled={busy || !affordable}
                aria-busy={loading}
                on:click={() => start(selection)}
                >{loading
                  ? '準備しています…'
                  : invited
                    ? `${name}に会いに行く`
                    : chapter === 13
                      ? '日常を話す'
                      : `${name}と出会う`}</button
              >
              {#if invited}<button
                  class="text-link"
                  disabled={busy}
                  aria-busy={saving === 'defer' + id}
                  on:click={() =>
                    save(
                      { action: 'defer', characterId: id, episodeId: episode.id },
                      'defer' + id,
                      `${name}のお誘いを見送りました。好感度は変わりません。`
                    )}>{saving === 'defer' + id ? '保存中…' : '今回は見送る'}</button
                >{/if}
            {:else if access === 'purchase' || access === 'plus'}<a
                class="text-link"
                href={`/pricing?character=${id}`}>遊べる範囲を見る →</a
              >
            {:else}<button class="text-link" disabled={busy} on:click={() => dispatch('free', id)}
                >自由練習へ →</button
              >{/if}
          {/if}
          {#if starting === id && startError}<p class="error" role="alert">{startError}</p>
            <button
              class="text-link"
              disabled={busy}
              on:click={() => {
                starting = null
                dispatch('refresh')
              }}>進行を再取得</button
            >{/if}
        </div>
      </article>
    {/each}
  </div>
</section>

<style>
  .intro a {
    display: flex;
    align-items: center;
    min-height: 44px;
    width: fit-content;
  }
  .notice,
  .error {
    margin-bottom: 18px;
  }
  .daily {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin: 0 0 20px;
  }
  select {
    max-width: 100%;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
  }
  .intro,
  article,
  .identity {
    display: flex;
    align-items: center;
    gap: 24px;
  }
  .intro {
    justify-content: space-between;
    margin: 20px 0 24px;
  }
  .intro > div {
    max-width: 42rem;
  }
  fieldset {
    border: 0;
    min-width: max-content;
    padding: 0;
  }
  legend,
  .from {
    color: var(--olive);
    font-size: var(--text-sm);
    font-weight: 700;
  }
  label {
    display: flex;
    min-height: 40px;
    gap: 8px;
    align-items: center;
    cursor: pointer;
  }
  input {
    accent-color: var(--accent);
  }
  .list {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 20px;
    overflow: hidden;
  }
  article {
    padding: 24px;
    gap: 28px;
  }
  article + article {
    border-top: 1px solid var(--border);
  }
  .invited {
    background: linear-gradient(105deg, #fffdf9, #fcf2ef);
  }
  .identity {
    flex: 0 0 34%;
    gap: 16px;
  }
  .art {
    width: 90px;
    flex-shrink: 0;
    overflow: hidden;
    border-radius: 45px 45px 14px 14px;
    background: var(--olive-soft);
  }
  .info {
    flex: 1;
    min-width: 0;
  }
  h3 span {
    color: var(--muted);
    font: normal var(--text-sm) var(--font-body);
  }
  .letter {
    flex: 1;
    min-width: 0;
  }
  .from {
    margin-top: 10px;
  }
  blockquote {
    font-size: var(--text-lead);
    line-height: 1.85;
  }
  .actions {
    display: grid;
    gap: 8px;
    flex: 0 0 12.5rem;
  }
  .text-link {
    min-height: 44px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.65;
    cursor: default;
  }
  .intro button {
    display: block;
    margin-top: 6px;
  }
  @media (max-width: 1000px) {
    article {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 16px;
    }
    .actions {
      grid-column: 1/-1;
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
  }
  @media (max-width: 700px) {
    .intro {
      display: block;
    }
    fieldset {
      margin-top: 16px;
      min-width: 0;
    }
    label {
      display: inline-flex;
      flex-wrap: wrap;
      font-size: var(--text-sm);
    }
    article {
      grid-template-columns: minmax(0, 1fr);
      padding: 18px;
    }
    .actions {
      display: grid;
      gap: 4px;
    }
    .art {
      width: 74px;
    }
    .identity {
      gap: 10px;
    }
  }
</style>
