import { useEffect, useState } from "react";
import { createExercise, listExercises } from "../api";
import type { Exercise } from "../types";

const BODY_PARTS = [
  { value: "chest", label: "胸" },
  { value: "back", label: "背中" },
  { value: "shoulder", label: "肩" },
  { value: "arm", label: "腕" },
  { value: "leg", label: "脚" },
  { value: "core", label: "腹" },
];

const EQUIPMENT = [
  { value: "barbell", label: "バーベル" },
  { value: "dumbbell", label: "ダンベル" },
  { value: "machine", label: "マシン" },
  { value: "cable", label: "ケーブル" },
  { value: "bodyweight", label: "自重" },
];

type Props = {
  onSelect: (exercise: Exercise) => void;
  onClose: () => void;
};

export function ExercisePickerSheet({ onSelect, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Exercise[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newBodyPart, setNewBodyPart] = useState(BODY_PARTS[0].value);
  const [newEquipment, setNewEquipment] = useState(EQUIPMENT[0].value);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handle = setTimeout(() => {
      listExercises(query || undefined).then(setResults);
    }, 150);
    return () => clearTimeout(handle);
  }, [query]);

  async function handleAdd() {
    if (!newName.trim()) return;
    setError(null);
    const result = await createExercise({
      name: newName.trim(),
      bodyPart: newBodyPart,
      equipment: newEquipment,
    });
    if (result.status === "duplicate") {
      setError("同じ名前の種目が既にあります。");
      onSelect(result.exercise);
      return;
    }
    onSelect(result.exercise);
  }

  return (
    <div className="sheet-overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-title">種目を選択</div>
        <input
          className="sheet-search"
          placeholder="種目名で検索（別名でも可）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <div className="sheet-list">
          {results.map((ex) => (
            <button key={ex.id} className="sheet-item" onClick={() => onSelect(ex)}>
              <span>{ex.name}</span>
              <span className="equip">{ex.equipment === "bodyweight" ? "自重" : ex.equipment}</span>
            </button>
          ))}
          {results.length === 0 && (
            <div className="empty-note">見つかりません。下から新規追加できます。</div>
          )}
        </div>

        {!showAddForm ? (
          <button className="btn-secondary" onClick={() => setShowAddForm(true)}>
            ＋ 新しい種目を追加
          </button>
        ) : (
          <div className="sheet-add-form">
            <input
              placeholder="種目名"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <select value={newBodyPart} onChange={(e) => setNewBodyPart(e.target.value)}>
              {BODY_PARTS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
            <select value={newEquipment} onChange={(e) => setNewEquipment(e.target.value)}>
              {EQUIPMENT.map((eq) => (
                <option key={eq.value} value={eq.value}>
                  {eq.label}
                </option>
              ))}
            </select>
            {error && <div className="error-note">{error}</div>}
            <button className="btn-primary" onClick={handleAdd} disabled={!newName.trim()}>
              追加して選択
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
