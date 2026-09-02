export type ExercisePreset = {
  name: string;
  aliases: string[];
  bodyPart: "chest" | "back" | "shoulder" | "arm" | "leg" | "core" | "cardio";
  equipment: string;
  // Omitted means "reps" — only the timed exercises below need to say so (docs/design.md §5.2).
  measure?: "reps" | "duration";
};

export const exercisePresets: ExercisePreset[] = [
  // 胸
  {
    name: "ベンチプレス",
    aliases: ["ベンチ", "BP", "bench press", "ベンチプレス（バーベル）"],
    bodyPart: "chest",
    equipment: "barbell",
  },
  {
    name: "インクラインベンチプレス",
    aliases: ["インクラインベンチ", "incline bench press", "インクライン"],
    bodyPart: "chest",
    equipment: "barbell",
  },
  {
    name: "デクラインベンチプレス",
    aliases: ["デクラインベンチ", "decline bench press"],
    bodyPart: "chest",
    equipment: "barbell",
  },
  {
    name: "ダンベルベンチプレス",
    aliases: ["DBベンチ", "dumbbell bench press"],
    bodyPart: "chest",
    equipment: "dumbbell",
  },
  {
    name: "インクラインダンベルプレス",
    aliases: ["incline dumbbell press", "インクラインダンベル"],
    bodyPart: "chest",
    equipment: "dumbbell",
  },
  {
    name: "ダンベルフライ",
    aliases: ["フライ", "dumbbell fly"],
    bodyPart: "chest",
    equipment: "dumbbell",
  },
  {
    name: "ケーブルフライ",
    aliases: ["cable fly", "ケーブルクロスオーバー"],
    bodyPart: "chest",
    equipment: "cable",
  },
  {
    name: "チェストプレス",
    aliases: ["chest press", "マシンチェストプレス"],
    bodyPart: "chest",
    equipment: "machine",
  },

  // 背中
  {
    name: "デッドリフト",
    aliases: ["DL", "deadlift", "デッドリフト（バーベル）"],
    bodyPart: "back",
    equipment: "barbell",
  },
  {
    name: "ルーマニアンデッドリフト",
    aliases: ["RDL", "romanian deadlift", "ルーマニアンデッド"],
    bodyPart: "back",
    equipment: "barbell",
  },
  {
    name: "ラットプルダウン",
    aliases: ["ラットプル", "lat pulldown"],
    bodyPart: "back",
    equipment: "machine",
  },
  {
    name: "バーベルロウ",
    aliases: ["ベントオーバーロウ", "barbell row", "bent over row"],
    bodyPart: "back",
    equipment: "barbell",
  },
  {
    name: "ダンベルロウ",
    aliases: ["ワンハンドロウ", "dumbbell row", "one arm row"],
    bodyPart: "back",
    equipment: "dumbbell",
  },
  {
    name: "シーテッドロウ",
    aliases: ["ケーブルロウ", "seated row", "seated cable row"],
    bodyPart: "back",
    equipment: "cable",
  },
  {
    name: "Tバーロウ",
    aliases: ["t-bar row", "Tバーローイング"],
    bodyPart: "back",
    equipment: "barbell",
  },

  // 肩
  {
    name: "ショルダープレス",
    aliases: ["shoulder press", "ミリタリープレス", "military press"],
    bodyPart: "shoulder",
    equipment: "barbell",
  },
  {
    name: "ダンベルショルダープレス",
    aliases: ["dumbbell shoulder press", "DBショルダープレス"],
    bodyPart: "shoulder",
    equipment: "dumbbell",
  },
  {
    name: "アーノルドプレス",
    aliases: ["arnold press", "アーノルド"],
    bodyPart: "shoulder",
    equipment: "dumbbell",
  },
  {
    name: "サイドレイズ",
    aliases: ["ラテラルレイズ", "lateral raise", "side raise"],
    bodyPart: "shoulder",
    equipment: "dumbbell",
  },
  {
    name: "フロントレイズ",
    aliases: ["front raise", "フロントレイズ（ダンベル）"],
    bodyPart: "shoulder",
    equipment: "dumbbell",
  },
  {
    name: "リアレイズ",
    aliases: ["リアデルトフライ", "rear raise", "rear delt fly"],
    bodyPart: "shoulder",
    equipment: "dumbbell",
  },
  {
    name: "アップライトロウ",
    aliases: ["upright row", "アップライトローイング"],
    bodyPart: "shoulder",
    equipment: "barbell",
  },
  {
    name: "シュラッグ",
    aliases: ["バーベルシュラッグ", "shrug"],
    bodyPart: "shoulder",
    equipment: "barbell",
  },

  // 腕
  {
    name: "バーベルカール",
    aliases: ["アームカール", "barbell curl"],
    bodyPart: "arm",
    equipment: "barbell",
  },
  {
    name: "ダンベルカール",
    aliases: ["dumbbell curl", "DBカール"],
    bodyPart: "arm",
    equipment: "dumbbell",
  },
  {
    name: "ハンマーカール",
    aliases: ["hammer curl", "ハンマー"],
    bodyPart: "arm",
    equipment: "dumbbell",
  },
  {
    name: "ケーブルカール",
    aliases: ["cable curl", "ケーブルアームカール"],
    bodyPart: "arm",
    equipment: "cable",
  },
  {
    name: "トライセプスエクステンション",
    aliases: ["フレンチプレス", "triceps extension", "french press"],
    bodyPart: "arm",
    equipment: "dumbbell",
  },
  {
    name: "ケーブルプッシュダウン",
    aliases: ["トライセプスプッシュダウン", "pushdown", "triceps pushdown"],
    bodyPart: "arm",
    equipment: "cable",
  },
  {
    name: "スカルクラッシャー",
    aliases: ["skull crusher", "ライイングエクステンション"],
    bodyPart: "arm",
    equipment: "barbell",
  },
  {
    name: "リストカール",
    aliases: ["wrist curl", "手首カール"],
    bodyPart: "arm",
    equipment: "dumbbell",
  },

  // 脚
  {
    name: "スクワット",
    aliases: ["SQ", "squat", "バーベルスクワット", "バックスクワット"],
    bodyPart: "leg",
    equipment: "barbell",
  },
  {
    name: "フロントスクワット",
    aliases: ["front squat", "フロントスクワット（バーベル）"],
    bodyPart: "leg",
    equipment: "barbell",
  },
  {
    name: "レッグプレス",
    aliases: ["leg press", "レッグプレス（マシン）"],
    bodyPart: "leg",
    equipment: "machine",
  },
  {
    name: "レッグエクステンション",
    aliases: ["leg extension", "レッグエクステ"],
    bodyPart: "leg",
    equipment: "machine",
  },
  {
    name: "レッグカール",
    aliases: ["leg curl", "レッグカール（マシン）"],
    bodyPart: "leg",
    equipment: "machine",
  },
  {
    name: "ランジ",
    aliases: ["lunge", "ダンベルランジ"],
    bodyPart: "leg",
    equipment: "dumbbell",
  },
  {
    name: "ブルガリアンスクワット",
    aliases: ["bulgarian squat", "bulgarian split squat"],
    bodyPart: "leg",
    equipment: "dumbbell",
  },
  {
    name: "カーフレイズ",
    aliases: ["calf raise", "カーフレイズ（マシン）"],
    bodyPart: "leg",
    equipment: "machine",
  },
  {
    name: "ヒップスラスト",
    aliases: ["hip thrust", "バーベルヒップスラスト"],
    bodyPart: "leg",
    equipment: "barbell",
  },
  {
    name: "アブダクション",
    aliases: ["abduction", "ヒップアブダクション"],
    bodyPart: "leg",
    equipment: "machine",
  },

  // 体幹
  {
    name: "ケーブルクランチ",
    aliases: ["cable crunch", "ケーブルクランチ（腹筋）"],
    bodyPart: "core",
    equipment: "cable",
  },
  {
    name: "サイドベント",
    aliases: ["side bend", "ダンベルサイドベント"],
    bodyPart: "core",
    equipment: "dumbbell",
  },

  // 自重（v1対象・2026-08-18確定 / docs/design.md §5.1）
  // d8bdb36 で除外された定義を git show d8bdb36 -- src/seed/exercises.ts から復元したもの。
  {
    name: "ディップス",
    aliases: ["dips", "チェストディップス"],
    bodyPart: "chest",
    equipment: "bodyweight",
  },
  {
    name: "プッシュアップ",
    aliases: ["腕立て伏せ", "腕立て", "push up", "プッシュアップ（腕立て）"],
    bodyPart: "chest",
    equipment: "bodyweight",
  },
  {
    name: "チンニング",
    aliases: ["懸垂", "pull up", "プルアップ", "チンアップ"],
    bodyPart: "back",
    equipment: "bodyweight",
  },
  {
    name: "クランチ",
    aliases: ["crunch", "腹筋クランチ"],
    bodyPart: "core",
    equipment: "bodyweight",
  },
  {
    name: "シットアップ",
    aliases: ["腹筋", "sit up"],
    bodyPart: "core",
    equipment: "bodyweight",
  },
  {
    name: "レッグレイズ",
    aliases: ["leg raise", "レッグレイズ（腹筋）"],
    bodyPart: "core",
    equipment: "bodyweight",
  },
  {
    name: "ハンギングレッグレイズ",
    aliases: ["hanging leg raise", "ハンギングレッグ"],
    bodyPart: "core",
    equipment: "bodyweight",
  },
  {
    name: "アブローラー",
    aliases: ["ab roller", "ab wheel", "腹筋ローラー"],
    bodyPart: "core",
    equipment: "bodyweight",
  },
  {
    name: "ロシアンツイスト",
    aliases: ["russian twist", "ロシアンツイスト（体幹）"],
    bodyPart: "core",
    equipment: "bodyweight",
  },

  // 時間計測種目（FUJ-764 で v1 に追加。docs/design.md §5.2）
  {
    name: "プランク",
    aliases: ["plank", "フロントプランク"],
    bodyPart: "core",
    equipment: "bodyweight",
    measure: "duration",
  },
  {
    name: "サイドプランク",
    aliases: ["side plank", "サイドプランク（体幹）"],
    bodyPart: "core",
    equipment: "bodyweight",
    measure: "duration",
  },
  {
    name: "ランニング",
    aliases: ["ラン", "running", "ジョギング", "jog"],
    bodyPart: "cardio",
    equipment: "bodyweight",
    measure: "duration",
  },
  {
    name: "ウォーキング",
    aliases: ["walking", "歩く"],
    bodyPart: "cardio",
    equipment: "bodyweight",
    measure: "duration",
  },
  {
    name: "エアロバイク",
    aliases: ["バイク", "exercise bike", "エアロバイク（有酸素）"],
    bodyPart: "cardio",
    equipment: "machine",
    measure: "duration",
  },
];
