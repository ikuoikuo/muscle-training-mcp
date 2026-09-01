import { useEffect, useState } from "react";
import { createExercise, listExercises } from "../api";
import { BODY_PARTS, EQUIPMENT, groupByBodyPart } from "../exerciseCategories";
import type { Exercise } from "../types";

type Props = {
  onSelect: (exercise: Exercise) => void;
  onClose: () => void;
};

export function ExercisePickerSheet({ onSelect, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Exercise[]>([]);
  const [category, setCategory] = useState<string | null>(null);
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

  // query が空のとき results は全種目なので、そのままカテゴリ分けに使える。
  // 検索中はカテゴリを横断して出す（部位をまたいだ絞り込みの逃げ道）。
  const categories = groupByBodyPart(results);
  const selected = categories.find((c) => c.value === category);
  const listed = query ? results : (selected?.items ?? []);
  const showCategories = !query && !selected;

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
        <div className="sheet-title">
          {selected && !query ? (
            <button className="sheet-back" onClick={() => setCategory(null)}>
              ← 部位
            </button>
          ) : null}
          {selected && !query ? selected.label : "種目を選択"}
        </div>
        <input
          className="sheet-search"
          placeholder="種目名で検索（別名でも可）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {showCategories ? (
          <div className="sheet-categories">
            {categories.map((c) => (
              <button key={c.value} className="category-card" onClick={() => setCategory(c.value)}>
                <span className="category-label">{c.label}</span>
                <span className="category-count">{c.items.length}種目</span>
              </button>
            ))}
            {categories.length === 0 && (
              <div className="empty-note">種目がありません。下から新規追加できます。</div>
            )}
          </div>
        ) : (
          <div className="sheet-list">
            {listed.map((ex) => (
              <button key={ex.id} className="sheet-item" onClick={() => onSelect(ex)}>
                <span>{ex.name}</span>
                <span className="equip">{ex.equipment === "bodyweight" ? "自重" : ex.equipment}</span>
              </button>
            ))}
            {listed.length === 0 && (
              <div className="empty-note">見つかりません。下から新規追加できます。</div>
            )}
          </div>
        )}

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
