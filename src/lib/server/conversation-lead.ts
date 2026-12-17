import type { CharacterId } from '$lib/adventure'
import type { CoachingProfileId } from './practice-coaching'

const voices: Record<CharacterId, string> = {
  aoi: '景色や小さな発見から穏やかに誘う',
  rin: '率直な感想と軽い冗談で話題を広げる',
  shiori: '間を大事に、興味を持った言葉を一つ拾う',
  yu: '自分の感じ方を少し話して控えめに尋ねる',
  sota: '好奇心を見せ、自分から明るく話題を出す',
  ren: '短く丁寧に反応し、得意な話なら熱を込める'
}

export function conversationLead(
  id: CharacterId,
  profile: CoachingProfileId,
  prior: { userText: string; assistantText: string }[],
  text: string,
  final: boolean
) {
  const voice = voices[id]
  if (final || !['first_meeting', 'interests', 'positive_event', 'general'].includes(profile))
    return undefined
  if (
    /(?:今日はここまで|もう帰|帰ります|やめたい|また今度|遠慮し|おやすみ|さようなら|さよなら|またね|話したくない)/u.test(
      text
    )
  )
    return '断りや終わりの意思を尊重し、引き止めず、話題や問いを追加しない。文脈上の引用は区別する。'
  const last = prior.at(-1)
  const hasQuestion = (s: string) =>
    /[？?]|(?:ですか|ますか|かな|どう思う|どうです)[。！!\s]*$/u.test(s)
  const short = (s: string) => Array.from(s.trim()).length <= 16
  const lead = hasQuestion(text)
    ? '問いにはまず答える。直前に尋ねていれば質問を重ねず、具体的な感想を返す。'
    : last && hasQuestion(last.assistantText)
      ? '質問を重ねず、返事を具体的に受け止め、次の話につながる自分の感想を一つ話す。'
      : last && short(last.userText) && short(text)
        ? '短い返事が続いたら、同じ話題から答えやすい具体的な話を一つ出す。'
        : short(text)
          ? '自分の感想を添え、相手の言葉から一つだけ自然に尋ねてよい。'
          : '相手が広げた話を遮らず、興味を持った点に具体的に反応する。'
  return `${voice}。${lead}相手が話している時は聞き役に回る。断り・保留・終了の意思は最優先し、問いかけや話題の追加を控える。`
}
