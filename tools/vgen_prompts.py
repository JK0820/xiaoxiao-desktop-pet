# -*- coding: utf-8 -*-
"""v1.0.9 动作视频生成队列（VideoGen 手动逐条执行时的提示词清单）
剩余 32 条：manman 9, niannian 12, xiaoxiao 11
角色描述:
  manman : chubby cute 3D cartoon baby in cream beige pajamas with a small flower hairpin
  niannian: little 3D cartoon girl in white dress with flower headband
  xiaoxiao: cute 3D cartoon girl with short brown hair, white blouse and beige skirt
公共尾缀:
  Keep the exact same outfit colors and skin tone as the input first frame, no color shift.
  Solid pure green screen background #00FF00, no shadows, static fixed camera, no zoom.
  Smooth animation, seamless loop.  (seconds=4)
动作动词组:
"""
QUEUE = {
 "manman": {
  "read":    "sitting and holding an open picture book, looking down at the pages attentively, slowly turning a page, gentle breathing and slight head movement while reading",
  "game":    "holding a game controller with both hands, playing a video game excitedly, pressing buttons, body leaning slightly left and right following the gameplay, focused happy expression looking ahead",
  "petcat":  "crouching and gently stroking a fluffy teddy bear, soft smile, gentle head tilt, careful tender hand movements",
  "water":   "holding a small watering can, watering a little potted flower, leaning slightly toward the pot, careful and gentle motion, happy relaxed face",
  "desknap": "napping on a small wooden desk, head resting on folded arms, sleeping peacefully with slow gentle breathing, body rising and falling softly",
  "laugh":   "laughing heartily, head tilting back a little, shoulders bouncing with laughter, eyes squeezed happily, joyful expression",
  "chair":   "sitting on a wooden rocking chair, the chair rocking gently back and forth, relaxed happy expression, slight head sway following the rocking",
  "coffee":  "sitting at a small round table, stirring a cup of coffee with a spoon, then lifting the cup to sip, calm content expression",
  "travel":  "walking forward cheerfully with a small backpack, waving one hand, light bouncy steps, excited smile looking ahead",
 },
 "niannian": {
  "idle":    "standing facing the camera, gentle breathing, subtle body sway, natural eye blinking and glancing around with lively eyes, slight hair movement",
  "run":     "jogging and running forward cheerfully in place, arms swinging naturally, dress and hair bouncing with motion, happy expression looking ahead",
  "music":   "wearing headphones, swaying and bobbing to music rhythm, eyes closed enjoying the song, head and shoulders moving gently with the beat",
  "read":    "sitting and holding an open book, looking down at the pages attentively, slowly turning a page, gentle breathing and slight head movement while reading",
  "game":    "holding a game controller with both hands, playing a video game excitedly, pressing buttons, body leaning slightly left and right, focused happy expression",
  "petcat":  "crouching and gently stroking a fluffy teddy bear, soft smile, gentle head tilt, careful tender hand movements",
  "water":   "holding a small watering can, watering a little potted flower, leaning slightly toward the pot, careful gentle motion, happy relaxed face",
  "desknap": "napping on a small wooden desk, head resting on folded arms, sleeping peacefully with slow gentle breathing, body rising and falling softly",
  "laugh":   "laughing heartily, head tilting back a little, shoulders bouncing with laughter, eyes squeezed happily, joyful expression",
  "chair":   "sitting on a wooden rocking chair, the chair rocking gently back and forth, relaxed happy expression, slight head sway following the rocking",
  "coffee":  "sitting at a small round table, stirring a cup of coffee with a spoon, then lifting the cup to sip, calm content expression",
  "travel":  "walking forward cheerfully with a small backpack, waving one hand, light bouncy steps, excited smile looking ahead",
 },
 "xiaoxiao": {
  "run":     "jogging and running forward cheerfully in place, arms swinging naturally, hair and skirt bouncing with motion, happy expression looking ahead",
  "music":   "wearing big headphones, swaying and bobbing to music rhythm, eyes closed enjoying the song, head and shoulders moving gently with the beat",
  "read":    "sitting and holding an open book, looking down at the pages attentively, slowly turning a page, gentle breathing and slight head movement while reading",
  "game":    "holding a game controller with both hands, playing a video game excitedly, pressing buttons, body leaning slightly left and right, focused happy expression",
  "petcat":  "crouching and gently stroking a fluffy teddy bear, soft smile, gentle head tilt, careful tender hand movements",
  "water":   "holding a small watering can, watering a little potted flower, leaning slightly toward the pot, careful gentle motion, happy relaxed face",
  "desknap": "napping on a small wooden desk, head resting on folded arms, sleeping peacefully with slow gentle breathing, body rising and falling softly",
  "laugh":   "laughing heartily, head tilting back a little, shoulders bouncing with laughter, eyes squeezed happily, joyful expression",
  "chair":   "sitting on a wooden rocking chair, the chair rocking gently back and forth, relaxed happy expression, slight head sway following the rocking",
  "coffee":  "sitting at a small round table, stirring a cup of coffee with a spoon, then lifting the cup to sip, calm content expression",
  "travel":  "walking forward cheerfully with a small backpack, waving one hand, light bouncy steps, excited smile looking ahead",
 },
}

CHAR_DESC = {
 "manman": "A chubby cute 3D cartoon baby in cream beige pajamas with a small flower hairpin",
 "niannian": "A little cute 3D cartoon girl in white dress with a flower headband",
 "xiaoxiao": "A cute 3D cartoon girl with short brown hair, white blouse and beige skirt",
}
TAIL = " Keep the exact same outfit colors and skin tone as the input first frame, no color shift. Solid pure green screen background #00FF00, no shadows, static fixed camera, no zoom. Smooth animation, seamless loop."

def prompt(char, act):
    return f"{CHAR_DESC[char]}, {QUEUE[char][act]}." + TAIL

if __name__ == "__main__":
    import json
    out = []
    for ch, acts in QUEUE.items():
        for act in acts:
            out.append({"char": ch, "act": act,
                        "image": rf"C:\Users\Administrator\WorkBuddy\2026-12-27-14-53-50\muse-pet\tools\greenref\{ch}_{act}_ff.jpg",
                        "prompt": prompt(ch, act)})
    json.dump(out, open(r"tools\vgen_queue.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(out), "items queued")
