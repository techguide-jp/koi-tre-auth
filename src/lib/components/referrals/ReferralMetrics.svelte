<script lang="ts">
  import { referralMetrics, referralMetricLabels, type ReferralReport } from '$lib/referral'
  let { report }: { report: ReferralReport } = $props()
  const number = (n: number) => n.toLocaleString('ja-JP')
</script>

<div class="metrics">
  {#each referralMetrics as metric}<div class="metric">
      <span>{referralMetricLabels[metric]}</span><strong>{number(report.totals[metric])}</strong
      ><small>件</small>
    </div>{/each}
</div>
<p class="ops-muted">
  日本時間・{new Date(report.from).toLocaleDateString('ja-JP', {
    timeZone: 'Asia/Tokyo'
  })}〜{new Date(report.until).toLocaleDateString('ja-JP', {
    timeZone: 'Asia/Tokyo'
  })}。取得：{new Date(report.generatedAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}
</p>
<p class="ops-muted">
  保存できた紹介経由の利用を表示しています。紹介記録は実人数ではありません。1往復体験と通常練習は別に集計しています。
</p>
<details>
  <summary>日ごとの利用を見る</summary>
  <div class="table-wrap">
    <table>
      <thead
        ><tr
          ><th>日付</th>{#each referralMetrics as metric}<th>{referralMetricLabels[metric]}</th
            >{/each}</tr
        ></thead
      ><tbody
        >{#each [...report.daily].reverse() as day}<tr
            ><th>{day.date}</th>{#each referralMetrics as metric}<td
                >{number(day.counts[metric])}</td
              >{/each}</tr
          >{/each}</tbody
      >
    </table>
  </div>
</details>

<style>
  .metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin: 24px 0;
  }
  .metric {
    border: 1px solid var(--border);
    background: #fffdf8;
    padding: 18px;
    border-radius: 12px;
  }
  .metric span {
    display: block;
    font-size: var(--text-sm);
    color: var(--muted);
  }
  strong {
    display: inline-block;
    font-size: 2rem;
    margin: 8px 6px 0 0;
  }
  small {
    color: var(--muted);
  }
  summary {
    cursor: pointer;
    padding: 12px 0;
  }
  .table-wrap {
    overflow: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    min-width: 750px;
    font-size: var(--text-sm);
  }
  th,
  td {
    text-align: right;
    padding: 12px;
    border-bottom: 1px solid var(--border);
  }
  th:first-child {
    text-align: left;
  }
  @media (max-width: 600px) {
    .metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .metric {
      padding: 12px;
    }
  }
</style>
