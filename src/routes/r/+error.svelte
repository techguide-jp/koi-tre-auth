<script lang="ts">
  import { page } from '$app/state'
</script>

<div class="referral-error">
  <p class="eyebrow">Koi-Treのご案内</p>
  <h1>
    {page.status === 404 ? 'この紹介リンクは現在利用できません' : '紹介ページを開けませんでした'}
  </h1>
  <p>
    {page.status === 404
      ? '紹介リンクが停止されているか、URLが異なる可能性があります。一般の無料体験は、こちらからご利用いただけます。'
      : '時間をおいて開き直してください。一般の無料体験や会話ネタ帳もご利用いただけます。'}
  </p>
  <div class="actions">
    <a class="button primary" href="/try">登録せずに1往復を体験する →</a>
    <a class="button secondary" href="/topics">会話ネタ帳へ</a>
  </div>
</div>

<style>
  .referral-error {
    max-width: 44rem;
    margin: 56px auto;
    line-height: 1.9;
  }
  h1 {
    font-size: clamp(1.5rem, 4vw, 2.2rem);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 28px;
  }
</style>
