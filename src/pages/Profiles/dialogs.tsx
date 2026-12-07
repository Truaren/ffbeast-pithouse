import { useState } from "react";
import { toast } from "sonner";

import { Button, Dialog, Select } from "@/components/ui";
import { errorText } from "@/native";
import { createProfile } from "@/profile-actions";
import { publishPreset } from "@/server";
import { useAppPreferencesStore, useProfileStore } from "@/stores";
import type { Profile } from "@/types";

import type { GameCovers } from "./games";

const OTHER = "other:";

const GameField = ({
  value,
  emptyLabel,
  covers,
  onChange,
}: {
  value: string;
  emptyLabel: string;
  covers: GameCovers;
  onChange: (game: string) => void;
}) => {
  const [isOther, setIsOther] = useState(
    value !== "" && !covers.names.includes(value),
  );
  return (
    <>
      <div className="dialog_row">
        <span>Game</span>
        <Select
          label="Game"
          value={isOther ? OTHER : value}
          options={[
            { value: "", label: emptyLabel },
            ...covers.names.map((name) => ({ value: name, label: name })),
            { value: OTHER, label: "Another game..." },
          ]}
          onChange={(v) => {
            setIsOther(v === OTHER);
            onChange(v === OTHER ? "" : v);
          }}
        />
      </div>
      {isOther && (
        <label>
          Name of the game
          <input
            type="text"
            required
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      )}
    </>
  );
};

export const NewProfileDialog = ({
  covers,
  onClose,
}: {
  covers: GameCovers;
  onClose: () => void;
}) => {
  const [name, setName] = useState("");
  const [game, setGame] = useState("");
  return (
    <Dialog
      onClose={onClose}
      onSubmit={() => {
        if (createProfile(name, game.trim())) onClose();
      }}
    >
      <h2>New profile</h2>
      <p>It starts with the settings your wheel has right now.</p>
      <label>
        Name
        <input
          type="text"
          required
          autoFocus
          value={name}
          placeholder="For example: GT3 rain"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <GameField
        value={game}
        emptyLabel="Any game"
        covers={covers}
        onChange={setGame}
      />
      <footer>
        <span />
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim()}>
          Create
        </Button>
      </footer>
    </Dialog>
  );
};

export const ChangeGameDialog = ({
  profile,
  covers,
  onClose,
}: {
  profile: Profile;
  covers: GameCovers;
  onClose: () => void;
}) => {
  const [game, setGame] = useState(covers.ofProfile(profile));
  return (
    <Dialog
      onClose={onClose}
      onSubmit={() => {
        useProfileStore.getState().setGame(profile.id, game.trim());
        onClose();
      }}
    >
      <h2>{profile.name}: change game</h2>
      <GameField
        value={game}
        emptyLabel="Any game"
        covers={covers}
        onChange={setGame}
      />
      <footer>
        <span />
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Change</Button>
      </footer>
    </Dialog>
  );
};

const RIG_FIELDS = [
  ["psuVolts", "Power supply, volts", "24"],
  ["psuAmps", "Power supply, amps", "15"],
  ["motorSize", "Motor size, inches", "6.5"],
  ["windings", "Winding strands", "5"],
] as const;

export const PublishDialog = ({
  profile,
  covers,
  onClose,
}: {
  profile: Profile;
  covers: GameCovers;
  onClose: () => void;
}) => {
  const isPro = useAppPreferencesStore((s) => s.preferences.isPro);
  const [game, setGame] = useState(covers.ofProfile(profile));
  const [form, setForm] = useState({
    username: "",
    psuVolts: "",
    psuAmps: "",
    motorSize: "",
    windings: "",
    description: "",
  });
  const [isSending, setIsSending] = useState(false);

  const submit = async () => {
    setIsSending(true);
    try {
      await publishPreset(profile, game.trim(), isPro, form);
      toast.success(`Published "${profile.name}"`);
      onClose();
    } catch (e) {
      toast.error("The preset was not published", {
        description: errorText(e),
      });
      setIsSending(false);
    }
  };

  return (
    <Dialog onClose={onClose} onSubmit={() => void submit()}>
      <h2>Publish &quot;{profile.name}&quot;</h2>
      <GameField
        value={game}
        emptyLabel="Choose..."
        covers={covers}
        onChange={setGame}
      />
      <label>
        Your name
        <input
          type="text"
          required
          value={form.username}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
        />
      </label>
      <div className="dialog_grid">
        {RIG_FIELDS.map(([key, label, placeholder]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              required
              min="0"
              step="any"
              placeholder={placeholder}
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label>
        What is it good for? (optional)
        <textarea
          rows={3}
          maxLength={300}
          value={form.description}
          placeholder="Car, driving style, what it feels like"
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </label>
      <footer>
        <span>Everyone can see and install it.</span>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!game.trim() || isSending}>
          {isSending ? "Publishing..." : "Publish"}
        </Button>
      </footer>
    </Dialog>
  );
};
