// The Assistant call button. The dialog behind it lives in controllers/assistant

import { addStyle, findEl } from "@/utils/node-utils";

// The flat, themed circle the OpenWidget launcher used to be: a dark badge with the glyph punched out of it
addStyle(
  "assistant-bubble",
  /* css */ `
  body.view-only #assistantBubble {
    display: none !important;
  }

  #assistantBubble {
    position: fixed;
    right: 16px;
    bottom: 64px; /* clear of the scale bar in the corner */
    width: 40px;
    height: 40px;
    padding: 0;
    align-items: center;
    justify-content: center;
    border: 0;
    border-radius: 50%;
    background: var(--light-solid);
    cursor: pointer;
    user-select: none;
    box-shadow:
      0 1px 1px -1px rgb(0 0 0 / 13%),
      0 2px 5px -2px rgb(0 0 0 / 18%);
    animation: assistantBubbleIn 0.3s cubic-bezier(0.14, 0, 0, 1) backwards;
    z-index: 99;
  }

  #assistantBubble:focus-visible {
    outline: 2px solid var(--dark-solid);
    outline-offset: 3px;
  }

  /* the badge alone squishes under the press, the circle stays put, as the launcher did */
  #assistantBubble > .assistantBubbleBadge {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 18px;
    border-radius: 7px;
    background: #0d0b0c; /* fallback for browsers without color-mix */
    background: color-mix(in srgb, var(--dark-solid) 40%, #000000);
    color: var(--light-solid); /* the glyphs read as holes cut in the badge */
    font-size: 13px;
    line-height: 1;
    transition: transform 0.25s cubic-bezier(0.14, 0, 0, 1);
  }

  #assistantBubble:active > .assistantBubbleBadge {
    transform: scale(0.75);
  }

  /* both glyphs sit on top of each other: the question mark morphs into the rounded square
     under the pointer, and stays there while the dialog is open */
  #assistantBubble .icon-help,
  #assistantBubble .assistantBubbleMinimize {
    position: absolute;
    transition:
      opacity 0.2s ease-out,
      transform 0.25s cubic-bezier(0.14, 0, 0, 1);
  }

  #assistantBubble .icon-help {
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  #assistantBubble .assistantBubbleMinimize {
    inset: 0;
    width: 9px;
    height: 8px;
    margin: auto;
    border: 2px solid currentcolor;
    border-radius: 3px;
    opacity: 0;
    transform: scale(0.6);
  }

  #assistantBubble:hover .icon-help,
  #assistantBubble.open .icon-help {
    opacity: 0;
    transform: scale(0.6);
  }

  #assistantBubble:hover .assistantBubbleMinimize,
  #assistantBubble.open .assistantBubbleMinimize {
    opacity: 1;
    transform: none;
  }

  @keyframes assistantBubbleIn {
    from {
      opacity: 0;
      transform: scale(0.85);
    }

    to {
      opacity: 1;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    #assistantBubble,
    #assistantBubble > .assistantBubbleBadge,
    #assistantBubble .icon-help,
    #assistantBubble .assistantBubbleMinimize {
      animation: none;
      transition: none;
    }
  }
`
);

/** Show or hide the assistant bubble. The caller says which: this owns the button, not the preference */
export function toggleAssistant(shouldShow = options.app.ui.assistant === "show"): void {
  const bubble = findEl("assistantBubble");
  if (bubble) bubble.style.display = shouldShow ? "flex" : "none";
}

/** Mark the bubble as the open panel's button */
export function markAssistantOpen(opened: boolean): void {
  const bubble = findEl("assistantBubble");
  bubble?.classList.toggle("open", opened);
  bubble?.setAttribute("aria-expanded", String(opened));
}
