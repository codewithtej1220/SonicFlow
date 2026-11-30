/** Quill's live tips in Hindi, by rule id. Every rule in live-coach.ts needs one; the type checks that. */

import type { FillerHit } from "@/hooks/use-live-speech";
import type { CoachContext, RuleId } from "@/lib/live-coach";

type Text = string | ((c: CoachContext) => string);

export const recent = (hits: FillerHit[], t: number, window: number) => hits.filter((h) => t - h.t <= window);

/** The fillers in the current burst, quoted exactly as they were said. */
export const burstWords = (c: CoachContext) =>
  [...new Set(recent(c.fillers, c.t, 15).map((f) => `"${f.word}"`))].slice(0, 3).join(", ");

const GAZE: Record<string, string> = { left: "बाईं ओर", right: "दाईं ओर", up: "ऊपर", down: "नीचे" };

export const HINDI_TIPS: Record<RuleId, { title: string; message: Text }> = {
  out_of_frame: { title: "आप कैमरे में नहीं दिख रहे", message: "वापस फ़्रेम में आएं, ताकि आपका चेहरा दिखे।" },
  too_close: { title: "कैमरे के बहुत पास", message: "थोड़ा पीछे बैठें। सिर और कंधे दोनों दिखने चाहिए।" },
  too_far: { title: "थोड़ा पास आएं", message: "आप बहुत दूर हैं। यहां से चेहरे के भाव ठीक से नहीं दिखते।" },
  off_center: { title: "बीच में आएं", message: "थोड़ा खिसकें, ताकि आपका चेहरा फ़्रेम के बीच में रहे।" },
  looking_away: {
    title: "फिर से कैमरे की तरफ़ देखें",
    message: (c) => `आपकी नज़र ${GAZE[c.body?.gazeAway ?? ""] ?? "कहीं और"} चली गई। ऐसे बोलें जैसे कैमरा कोई इंसान हो।`,
  },
  looking_down: { title: "नज़र ऊपर रखें", message: "नोट्स पर एक नज़र डालें, फिर कैमरे की तरफ़ देखें।" },
  head_restless: { title: "सिर स्थिर रखें", message: "सिर ज़्यादा हिलाने से घबराहट दिख सकती है। ज़ोर देने के लिए हाथों का इस्तेमाल करें।" },
  head_tilt: { title: "सिर सीधा रखें", message: "आपका सिर झुका हुआ है। सीधा सिर आत्मविश्वास दिखाता है।" },
  over_nodding: { title: "सिर कम हिलाएं", message: "बोलते समय बार-बार सिर हिलाने से लग सकता है कि आप मंज़ूरी चाह रहे हैं।" },
  tense: { title: "चेहरे को ढीला छोड़ें", message: "माथे पर तनाव दिख रहा है। जबड़ा ढीला करें और आराम से बोलें।" },
  slouching: { title: "सीधे बैठें", message: "आप झुककर बैठे हैं। कंधे पीछे और ठुड्डी सीधी रखें। इससे आवाज़ भी स्थिर रहती है।" },
  shoulder_tilt: { title: "कंधे सीधे रखें", message: "आप एक तरफ़ झुके हुए हैं। सीधे होकर बैठें।" },
  arms_crossed: { title: "हाथ खोलें", message: "बंधे हुए हाथ दूरी दिखाते हैं। हाथ खुले रखें।" },
  face_touch: { title: "चेहरे से हाथ हटाएं", message: "चेहरा छूने से घबराहट दिखती है। हाथ ठुड्डी से नीचे रखें।" },
  fidgeting: { title: "हाथ स्थिर रखें", message: "जब हाथों से इशारा न कर रहे हों, तो उन्हें साथ में आराम से रखें।" },
  no_gestures: { title: "हाथों का इस्तेमाल करें", message: "हाथ फ़्रेम में लाएं। सहज इशारों से बात ज़्यादा असर करती है।" },
  filler_burst: {
    title: "फ़िलर शब्द बढ़ रहे हैं",
    message: (c) => `${burstWords(c)} की जगह चुपचाप एक पल रुकें। छोटा सा विराम आत्मविश्वास दिखाता है।`,
  },
  filler_rate: {
    title: "फ़िलर बहुत ज़्यादा हैं",
    message: (c) => `पिछले एक मिनट में ${recent(c.fillers, c.t, 60).length} फ़िलर आए। धीरे बोलें और बीच में रुकें।`,
  },
  hedging: { title: "पक्के यकीन से बोलें", message: "\"शायद\" या \"मुझे लगता है\" जैसी बातें कम करें। अपने मुख्य पॉइंट यकीन से कहें।" },
  too_fast: {
    title: "धीरे बोलें",
    message: (c) => `आप लगभग ${c.wpm} शब्द प्रति मिनट बोल रहे हैं। ${c.wpmRange[0]}–${c.wpmRange[1]} रखें और हर पॉइंट के बाद रुकें।`,
  },
  too_slow: {
    title: "थोड़ा तेज़ बोलें",
    message: (c) => `आप लगभग ${c.wpm} शब्द प्रति मिनट बोल रहे हैं। थोड़े जोश से बोलें, ताकि सुनने वालों का ध्यान बना रहे।`,
  },
  long_silence: { title: "बोलते रहें", message: "भूल गए कि आगे क्या कहना है? पिछली बात को दूसरे शब्दों में कहें और आगे बढ़ें।" },
  too_quiet: { title: "थोड़ा ज़ोर से बोलें", message: "आपकी आवाज़ धीमी है। ज़ोर से बोलें या माइक के पास आएं।" },
  praise_eye_contact: { title: "बहुत अच्छा आई कॉन्टैक्ट", message: "पिछले एक मिनट से आप कैमरे की तरफ़ अच्छी तरह देख रहे हैं।" },
  praise_clean: { title: "बहुत साफ़ बोल रहे हैं", message: "पिछले एक मिनट में कोई फ़िलर नहीं आया। ऐसे ही जारी रखें।" },
};
