// @vitest-environment jsdom
/**
 * InteractiveNarration — renders narration text with inline `[[id|display]]`
 * markers as clickable hotspots. Tests cover marker parsing, the
 * clickability gate (turn vs current location), verb-gated click, and
 * the separate `newlyUnlockedLocations` "Neuer Weg:" pills.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { InteractiveNarration } from '@/components/adventure/InteractiveNarration';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    i18n: { language: 'de' },
  }),
}));

const skeleton: AdventureSkeleton = {
  schemaVersion: 1,
  beats: [],
  npcs: [
    {
      id: 'fidibus',
      name: { de: 'Fidibus', en: 'Fidibus' },
      role: { de: '', en: '' },
      dialogueHints: { de: '', en: '' },
      initialStatus: 'friendly',
    },
  ],
  locations: [
    {
      id: 'forsthaus_stube',
      name: { de: 'Stube', en: 'Living Room' },
      description: { de: '', en: '' },
      biome: 'forest',
      npcIds: [],
      connectionIds: ['frostige_waldlichtung'],
      interactables: [],
    },
    {
      id: 'frostige_waldlichtung',
      name: { de: 'Waldlichtung', en: 'Clearing' },
      description: { de: '', en: '' },
      biome: 'snow',
      npcIds: [],
      connectionIds: [],
      interactables: [],
    },
  ],
  items: [],
  startBeatId: 1,
  startLocationId: 'forsthaus_stube',
  winCondition: { de: '', en: '' },
  failCondition: { de: '', en: '' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: 'Marit', en: 'Marit' },
    look: { text: { de: '', en: '' } },
  },
};

describe('InteractiveNarration', () => {
  it('renders inline marker as clickable button when turn happened in current location', () => {
    render(
      <InteractiveNarration
        text="Du siehst [[fidibus|Fidibus]] vor dem Kamin."
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb="TALK"
      />,
    );

    const btn = screen.getByRole('button', { name: 'Fidibus' });
    expect(btn).toBeInTheDocument();
    expect(btn).not.toBeDisabled();
  });

  it('fires onEntityClick with the marker id when clicked', () => {
    const onClick = vi.fn();
    render(
      <InteractiveNarration
        text="Du siehst [[fidibus|Fidibus]] vor dem Kamin."
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb="TALK"
        onEntityClick={onClick}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Fidibus' }));
    expect(onClick).toHaveBeenCalledWith('fidibus');
  });

  it('disables hotspot buttons when no verb is selected', () => {
    render(
      <InteractiveNarration
        text="Du siehst [[fidibus|Fidibus]] vor dem Kamin."
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
      />,
    );
    expect(screen.getByRole('button', { name: 'Fidibus' })).toBeDisabled();
  });

  it('renders markers as plain text when turn happened in a different location', () => {
    render(
      <InteractiveNarration
        text="Du sahst [[fidibus|Fidibus]] vor dem Kamin."
        skeleton={skeleton}
        locale="de"
        turnLocationId="frostige_waldlichtung"
        currentLocationId="forsthaus_stube"
        selectedVerb="TALK"
      />,
    );
    expect(screen.queryByRole('button', { name: 'Fidibus' })).not.toBeInTheDocument();
    expect(screen.getByText(/Du sahst Fidibus vor dem Kamin\./)).toBeInTheDocument();
  });

  it('renders multiple markers for the same id as independent clickable buttons', () => {
    render(
      <InteractiveNarration
        text="[[fidibus|Fidibus]] und nochmal [[fidibus|er]]."
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb="TALK"
      />,
    );
    expect(screen.getByRole('button', { name: 'Fidibus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'er' })).toBeInTheDocument();
  });

  it('renders newlyUnlockedLocations as "Neuer Weg:"-pills below the text', () => {
    const onLocationClick = vi.fn();
    render(
      <InteractiveNarration
        text="Ein neuer Pfad öffnet sich."
        newlyUnlockedLocations={['frostige_waldlichtung']}
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
        onLocationHintClick={onLocationClick}
      />,
    );
    const pill = screen.getByRole('button', { name: /Waldlichtung/ });
    expect(pill).toBeInTheDocument();
    fireEvent.click(pill);
    expect(onLocationClick).toHaveBeenCalledWith('frostige_waldlichtung');
  });

  it('hides pills when turn is from a different location than the player currently stands in', () => {
    render(
      <InteractiveNarration
        text="Ein neuer Pfad öffnet sich."
        newlyUnlockedLocations={['frostige_waldlichtung']}
        skeleton={skeleton}
        locale="de"
        turnLocationId="frostige_waldlichtung"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
      />,
    );
    expect(screen.queryByRole('button', { name: /Waldlichtung/ })).not.toBeInTheDocument();
  });

  it('regression: alte Tagebuch wording renders the LLM-natural form as clickable', () => {
    // Even though the skeleton-canonical name would be 'Altes Tagebuch'
    // (strong declension), the LLM marked the natural German form and
    // the user clicks exactly what they see.
    render(
      <InteractiveNarration
        text="Fidibus zeigt auf das [[geheimnisvolles_tagebuch|alte Tagebuch]] auf dem Tisch."
        skeleton={{
          ...skeleton,
          locations: [
            {
              ...skeleton.locations[0],
              interactables: [
                {
                  id: 'geheimnisvolles_tagebuch',
                  name: { de: 'Altes Tagebuch', en: 'Old Diary' },
                  look: { text: { de: '', en: '' } },
                  tier: 'chain',
                  defaultGateMessage: { de: '', en: '' },
                },
              ],
            },
            skeleton.locations[1],
          ],
        }}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb="LOOK"
      />,
    );
    expect(screen.getByRole('button', { name: 'alte Tagebuch' })).toBeInTheDocument();
  });
});

describe('InteractiveNarration — minigame markers', () => {
  it('renders a `[[minigame:ix:<id>|🎲 …]]` marker as a clickable button', () => {
    const onClick = vi.fn();
    render(
      <InteractiveNarration
        text="Setup. [[minigame:ix:alte_truhe|🎲 Spiel starten]]"
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
        onMinigameMarkerClick={onClick}
      />,
    );
    const btn = screen.getByRole('button', { name: /Spiel starten/ });
    expect(btn).toBeInTheDocument();
    expect(btn).not.toBeDisabled();
  });

  it('fires onMinigameMarkerClick with parsed contextType + contextId', () => {
    const onClick = vi.fn();
    render(
      <InteractiveNarration
        text="[[minigame:self:dare_inner_leap|🎲 Los geht\'s]]"
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
        onMinigameMarkerClick={onClick}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Los geht/ }));
    expect(onClick).toHaveBeenCalledWith('self', 'dare_inner_leap');
  });

  it('does NOT require a selected verb (unlike entity hotspots)', () => {
    const onClick = vi.fn();
    render(
      <InteractiveNarration
        text="[[minigame:ix:foo|🎲 Start]]"
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
        disabled={false}
        onMinigameMarkerClick={onClick}
      />,
    );
    const btn = screen.getByRole('button', { name: /Start/ });
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
  });

  it('remains clickable even when the turn happened in a different location', () => {
    const onClick = vi.fn();
    render(
      <InteractiveNarration
        text="[[minigame:ix:retry_target|🔄 Nochmal]]"
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube" // turn was here
        currentLocationId="frostige_waldlichtung" // player moved on
        selectedVerb={null}
        onMinigameMarkerClick={onClick}
      />,
    );
    const btn = screen.getByRole('button', { name: /Nochmal/ });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledWith('ix', 'retry_target');
  });

  it('renders as plain text when no onMinigameMarkerClick handler is provided', () => {
    render(
      <InteractiveNarration
        text="[[minigame:ix:foo|🎲 Start]]"
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
      />,
    );
    expect(screen.queryByRole('button', { name: /Start/ })).toBeNull();
  });

  it('disables the marker button when `disabled` is set', () => {
    const onClick = vi.fn();
    render(
      <InteractiveNarration
        text="[[minigame:ix:foo|🎲 Start]]"
        skeleton={skeleton}
        locale="de"
        turnLocationId="forsthaus_stube"
        currentLocationId="forsthaus_stube"
        selectedVerb={null}
        disabled={true}
        onMinigameMarkerClick={onClick}
      />,
    );
    const btn = screen.getByRole('button', { name: /Start/ });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });
});
