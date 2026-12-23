import { useEffect, useReducer, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useCamera } from "../camera/useCamera";
import { CameraStrip } from "../components/CameraStrip";
import { CommandPopup, HoldBar, type CommandFlash, type CommandKind } from "../components/CommandFeedback";
import { cookReducer, emptyCook } from "../cook/reducer";
import { applyScroll, pickScrollTarget } from "../scroll";
import { clearProgress, loadProgress, reconcileProgress, saveProgress } from "../progress";
import { useMe, useRecipe } from "../queries";
import { sanitizeStepHtml } from "../sanitize";
import { isSectionHeader, referencedIds, stepHeadingText, stepId } from "../steps";
import { useUi } from "../ui";
import type { SessionEvent } from "../gestures/session";

function isField(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

export function CookRoute() {
  const { slug = "" } = useParams();
  return <CookPage key={slug} slug={slug} />;
}

export function CookPage({ slug }: { slug: string }) {
  const { openSettings, openCheat } = useUi();
  const me = useMe();
  const recipeQuery = useRecipe(slug);
  const recipe = recipeQuery.data;
  const [state, dispatch] = useReducer(cookReducer, emptyCook);
  const [ready, setReady] = useState(false);
  const [flash, setFlash] = useState<CommandFlash | null>(null);
  const flashId = useRef(0);
  const stepRef = useRef<HTMLDivElement>(null);
  const ingRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastScrollAnnounce = useRef(0);

  const announce = (message: string) => {
    const node = liveRef.current;
    if (!node) return;
    node.textContent = "";
    window.setTimeout(() => {
      node.textContent = message;
    }, 20);
  };

  const showCommand = (kind: CommandKind, label: string) => {
    flashId.current += 1;
    setFlash({ id: flashId.current, kind, label });
  };

  const scrollBy = (direction: "up" | "down") => {
    const active = document.activeElement;
    const focused = active instanceof HTMLElement ? active.closest<HTMLElement>("[data-pane]") : null;
    const step = stepRef.current;
    const ingredients = ingRef.current;
    const which = pickScrollTarget(step, ingredients);
    const target = focused ?? (which === "step" ? step : ingredients);
    if (target) applyScroll(target, direction);
  };

  const apply = (event: SessionEvent) => {
    if (!recipe) return;
    const current = stateRef.current;
    const step = recipe.recipeInstructions[current.stepIndex];
    const id = step ? stepId(step, current.stepIndex) : "";
    if (event.type === "armed") announce("Armed");
    if (event.type === "disarmed") announce("Disarmed");
    if (event.type === "pause") announce("Camera paused");
    if (event.type === "next") {
      dispatch({ type: "next", count: recipe.recipeInstructions.length });
      announce("Next step");
      if (current.stepIndex < recipe.recipeInstructions.length - 1) showCommand("next", "Next step");
    }
    if (event.type === "previous") {
      dispatch({ type: "prev" });
      announce("Previous step");
      if (current.stepIndex > 0) showCommand("previous", "Previous step");
    }
    if (event.type === "mark-done" && step && !current.completedStepIds.includes(id)) {
      dispatch({ type: "mark-done", id });
      announce(`Step ${current.stepIndex + 1} marked done`);
      showCommand("mark-done", "Mark done");
    }
    if (event.type === "check-ingredient") {
      const ingredients = recipe.recipeIngredient.map((item) => ({
        ref: item.referenceId,
        name: (item.display ?? "").trim(),
        header: isSectionHeader(item),
      }));
      const next = ingredients.find((item) => !item.header && item.ref && !current.checkedIngredientRefs.includes(item.ref));
      if (next) {
        dispatch({ type: "check-next", ingredients });
        announce(`Checked ${next.name}`);
        showCommand("check-ingredient", `Checked ${next.name}`);
      }
    }
    if (event.type === "scroll") {
      scrollBy(event.direction);
      const now = performance.now();
      if (now - lastScrollAnnounce.current > 900) {
        lastScrollAnnounce.current = now;
        announce(event.direction === "up" ? "Scrolled up" : "Scrolled down");
        showCommand(event.direction === "up" ? "scroll-up" : "scroll-down", event.direction === "up" ? "Scrolled up" : "Scrolled down");
      }
    }
  };

  const { snap, start, stop } = useCamera(videoRef, canvasRef, apply);
  const phaseRef = useRef(snap.phase);
  phaseRef.current = snap.phase;

  useEffect(() => {
    if (!me.data || !recipe) return;
    const saved = loadProgress(me.data.id, recipe.id);
    if (saved) {
      const next = reconcileProgress(saved, recipe.recipeInstructions, recipe.recipeIngredient);
      dispatch({ type: "hydrate", state: { ...next, toast: null } });
    } else {
      dispatch({ type: "hydrate", state: emptyCook });
    }
    setReady(true);
  }, [me.data, recipe]);

  useEffect(() => {
    if (!ready || !me.data || !recipe) return;
    const handle = window.setTimeout(() => {
      saveProgress(me.data.id, recipe.id, {
        stepIndex: state.stepIndex,
        completedStepIds: state.completedStepIds,
        checkedIngredientRefs: state.checkedIngredientRefs,
        updatedAt: new Date().toISOString(),
      });
    }, 200);
    return () => window.clearTimeout(handle);
  }, [ready, state.stepIndex, state.completedStepIds, state.checkedIngredientRefs, me.data, recipe]);

  useEffect(() => {
    if (!state.toast) return;
    const handle = window.setTimeout(() => dispatch({ type: "dismiss-toast" }), 8000);
    return () => window.clearTimeout(handle);
  }, [state.toast]);

  useEffect(() => {
    if (import.meta.env.MODE === "production") return;
    window.__cook = {
      checkNext() {
        apply({ type: "check-ingredient" });
      },
      markDone() {
        apply({ type: "mark-done" });
      },
      undo() {
        dispatch({ type: "undo-check" });
      },
    };
    return () => {
      delete window.__cook;
    };
    // apply reads refs, so the latest recipe and cook state are used.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (document.querySelector("[role=dialog]")) return;
      if (event.key === "Escape") {
        if (phaseRef.current === "live") stop();
        return;
      }
      if (isField(event.target)) return;
      const count = recipe?.recipeInstructions.length ?? 0;
      if (event.key === "n" || event.key === "N" || event.key === "ArrowRight") {
        event.preventDefault();
        if (stateRef.current.stepIndex < count - 1) showCommand("next", "Next step");
        dispatch({ type: "next", count });
      } else if (event.key === "p" || event.key === "P" || event.key === "ArrowLeft") {
        event.preventDefault();
        if (stateRef.current.stepIndex > 0) showCommand("previous", "Previous step");
        dispatch({ type: "prev" });
      } else if (event.key === "c" || event.key === "C") {
        event.preventDefault();
        toggleCurrent();
      } else if (event.key === "Enter") {
        if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return;
        event.preventDefault();
        toggleCurrent();
      } else if (event.key === "ArrowUp" || event.key === "k" || event.key === "K") {
        event.preventDefault();
        scrollBy("up");
      } else if (event.key === "ArrowDown" || event.key === "j" || event.key === "J") {
        event.preventDefault();
        scrollBy("down");
      } else if (event.key === "i" || event.key === "I") {
        event.preventDefault();
        const boxes = [...document.querySelectorAll<HTMLInputElement>("[data-ingredient-check]")];
        if (boxes.length === 0) return;
        const index = boxes.indexOf(document.activeElement as HTMLInputElement);
        boxes[(index + 1) % boxes.length]?.focus();
      } else if (event.key === "x" || event.key === "X") {
        const el = document.activeElement;
        if (el instanceof HTMLInputElement && el.hasAttribute("data-ingredient-check")) {
          event.preventDefault();
          el.click();
        }
      } else if (event.key === "z" || event.key === "Z") {
        event.preventDefault();
        dispatch({ type: "undo-check" });
      } else if (event.key === "r" || event.key === "R") {
        if (phaseRef.current === "off" || phaseRef.current === "paused") void start();
      }
    }
    function toggleCurrent() {
      if (!recipe) return;
      const current = stateRef.current;
      const step = recipe.recipeInstructions[current.stepIndex];
      if (!step) return;
      const id = stepId(step, current.stepIndex);
      if (!current.completedStepIds.includes(id)) showCommand("mark-done", "Mark done");
      dispatch({ type: "toggle-step", id });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recipe, start, stop]);

  const clearFlash = () => setFlash(null);

  if (!slug) return <p>Missing recipe.</p>;
  if (recipeQuery.isLoading || me.isLoading) return <p>Loading recipe…</p>;
  if (recipeQuery.isError || !recipe) {
    return (
      <main className="page">
        <p role="alert">That recipe is not available.</p>
        <Link to="/" className="button-link">
          Search
        </Link>
      </main>
    );
  }

  const steps = recipe.recipeInstructions;
  const index = Math.min(state.stepIndex, Math.max(steps.length - 1, 0));
  const step = steps[index];
  const heading = step ? stepHeadingText(step) : null;
  const done = step ? state.completedStepIds.includes(stepId(step, index)) : false;
  const highlights = step ? referencedIds(step) : new Set<string>();
  const notes = (recipe.notes ?? []).filter((note) => (note.text ?? "").trim() || (note.title ?? "").trim());
  const cameraLabel = snap.phase === "live" ? "Pause" : snap.phase === "paused" ? "Resume" : snap.phase === "starting" ? "Starting…" : "Start camera";

  return (
    <main className="page cook">
      <HoldBar progress={snap.phase === "live" ? snap.hold : 0} />
      <CommandPopup flash={flash} onDone={clearFlash} />
      <div className="sr-only" aria-live="polite" ref={liveRef} />
      <header className="topbar">
        <div>
          <h1>{recipe.name}</h1>
          <p data-testid="step-position">
            Step {index + 1} of {steps.length}
          </p>
        </div>
        {recipe.image && (
          <img className="header-image" src={`/api/media/recipes/${recipe.id}/images/min-original.webp`} alt="" />
        )}
        <div className="row">
          <Link to="/?focus=1" className="button-link">
            Search
          </Link>
          <button type="button" onClick={() => (snap.phase === "live" ? stop() : snap.phase === "starting" ? undefined : void start())}>
            {cameraLabel}
          </button>
          <button type="button" onClick={openCheat}>
            Gestures
          </button>
          <button type="button" onClick={openSettings}>
            Settings
          </button>
        </div>
      </header>
      {snap.error && <p role="alert">{snap.error}</p>}
      <div className="cook-grid">
        <section className="ingredients" aria-label="Ingredients">
          <h2>Ingredients</h2>
          <div className="ingredient-scroll" data-pane="ingredients" ref={ingRef} tabIndex={0}>
            {recipe.recipeIngredient.map((item, itemIndex) => {
              if (isSectionHeader(item)) {
                return (
                  <h3 key={item.referenceId || itemIndex} className="ing-section">
                    {item.title}
                  </h3>
                );
              }
              const checked = state.checkedIngredientRefs.includes(item.referenceId);
              const highlighted = highlights.has(item.referenceId);
              return (
                <label key={item.referenceId || itemIndex} className={checked ? "ing-row done" : "ing-row"} data-highlighted={highlighted ? "true" : "false"}>
                  <input
                    type="checkbox"
                    data-ingredient-check
                    checked={checked}
                    onChange={() => dispatch({ type: "toggle-ingredient", ref: item.referenceId })}
                  />
                  <span>{item.display}</span>
                  {checked && <span aria-hidden="true">✓</span>}
                  {highlighted && <span className="in-step">In this step</span>}
                </label>
              );
            })}
          </div>
          {notes.length > 0 && (
            <details className="notes">
              <summary>Notes</summary>
              {notes.map((note, noteIndex) => (
                <section key={noteIndex}>
                  {note.title && <h3>{note.title}</h3>}
                  {note.text && <div dangerouslySetInnerHTML={{ __html: sanitizeStepHtml(note.text) }} />}
                </section>
              ))}
            </details>
          )}
          <button
            type="button"
            onClick={() => {
              if (me.data) clearProgress(me.data.id, recipe.id);
              dispatch({ type: "clear" });
              announce("Progress cleared");
            }}
          >
            Clear progress
          </button>
        </section>
        <section className="step-card" aria-label="Current step">
          {step && (
            <div className="step-scroll">
              <h2 className="step-title">
                <span className="step-num">{index + 1}</span>
                {done && <span aria-label="completed">✓ </span>}
                {heading}
              </h2>
              <div className="step-read">
                <div
                  className="step-body"
                  data-pane="step"
                  data-testid="step-scroller"
                  ref={stepRef}
                  tabIndex={0}
                  dangerouslySetInnerHTML={{ __html: sanitizeStepHtml(step.text || "") }}
                />
              </div>
            </div>
          )}
          <div className="step-actions" data-testid="step-actions">
            <button
              type="button"
              onClick={() => {
                if (index > 0) showCommand("previous", "Previous step");
                dispatch({ type: "prev" });
              }}
            >
              Previous
            </button>
            <button
              type="button"
              data-action="mark"
              aria-pressed={done}
              onClick={() => {
                if (!step) return;
                if (!done) showCommand("mark-done", "Mark done");
                dispatch({ type: "toggle-step", id: stepId(step, index) });
              }}
            >
              Mark done
            </button>
            <button
              type="button"
              onClick={() => {
                if (index < steps.length - 1) showCommand("next", "Next step");
                dispatch({ type: "next", count: steps.length });
              }}
            >
              Next
            </button>
          </div>
          <div className="neighbors">
            {[index - 1, index + 1]
              .filter((itemIndex) => itemIndex >= 0 && itemIndex < steps.length)
              .map((itemIndex) => {
                const item = steps[itemIndex];
                return (
                  <button key={stepId(item, itemIndex)} type="button" className="neighbor" onClick={() => dispatch({ type: "goto", index: itemIndex, count: steps.length })}>
                    <span>{state.completedStepIds.includes(stepId(item, itemIndex)) ? "✓" : itemIndex + 1}</span>
                    <span>{stepHeadingText(item) ?? ""}</span>
                  </button>
                );
              })}
          </div>
        </section>
      </div>
      <CameraStrip snap={snap} videoRef={videoRef} canvasRef={canvasRef} />
      {state.toast && (
        <div className="toast" role="status">
          <p>Checked {state.toast.name}</p>
          <button type="button" onClick={() => dispatch({ type: "undo-check" })}>
            Undo
          </button>
        </div>
      )}
    </main>
  );
}

