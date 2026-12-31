import { Controllers } from "@/controllers";
import { CULTURE_TYPES } from "@/data/culture-types";
import { CULTURE_TYPE_LABELS, DEMAND_CATEGORY_LABELS } from "@/data/id-labels";
import { KOPPEN_CLASSES, KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { DEMAND_CATEGORY_ICONS, DEMAND_PRIORITY } from "@/model/economy/demand";
import { DEFAULT_CARRIAGE, DEFAULT_CLUSTERING, Goods } from "@/model/economy/goods-generator";
import { Icons } from "@/model/icons";
import { Options } from "@/model/options/options-model";
import { Tags } from "@/model/tags";
import { getDecima, getDistance, getMoneyUnit } from "@/model/units";
import { goodIconLines } from "@/renderers/layers/draw-goods";
import { Layers } from "@/renderers/layers/layers";
import type { DemandCategory, Good } from "@/types/economy";
import { App } from "@/ui/app-commands";
import { eraLabel } from "@/ui/development-view";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { bindEconomyWiki, economyWikiButton } from "@/ui/economy-view";
import { toast } from "@/ui/toasts";
import { groupByValue } from "@/utils/array-utils";
import { getRandomColor } from "@/utils/color-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { capitalize, escapeHtml } from "@/utils/string-utils";
import { interpretDistribution } from "./goods-distribution-editor";

function open(editedGood?: Good, onUpdate?: () => void): void {
  const demandCoverageState: Partial<Record<DemandCategory, number>> = { ...(editedGood?.demandCoverage || {}) };
  const koppenOutputState: Partial<Record<KoppenClass, number>> = { ...(editedGood?.koppenOutput || {}) };

  const demandCoverageSummary = (): string => {
    const entries = DEMAND_PRIORITY.map(cat => [cat, demandCoverageState[cat] ?? 0] as const).filter(([, v]) => v > 0);
    if (!entries.length) return t("None");
    return entries
      .map(([cat, v]) => `${DEMAND_CATEGORY_ICONS[cat]} ${capitalize(DEMAND_CATEGORY_LABELS[cat])}: ${v}`)
      .join(", ");
  };

  const koppenOutputSummary = (): string => {
    const codes = KOPPEN_CODES.filter(code => (koppenOutputState[code] ?? 0) > 0);
    return listByValue(new Map(codes.map(code => [code, koppenOutputState[code]!])), renderKoppen);
  };

  const multipliers: { [K in MultiplierDimKey]?: Partial<Record<string, number>> } = {
    cultureType: { ...(editedGood?.multipliers?.cultureType ?? {}) },
    culture: { ...(editedGood?.multipliers?.culture ?? {}) },
    state: { ...(editedGood?.multipliers?.state ?? {}) },
    religion: { ...(editedGood?.multipliers?.religion ?? {}) },
    koppen: { ...(editedGood?.multipliers?.koppen ?? {}) },
    biome: { ...(editedGood?.multipliers?.biome ?? {}) },
    zone: { ...(editedGood?.multipliers?.zone ?? {}) }
  };

  const multiplierSummary = (dim: MultiplierDimKey): string => {
    const vals = multipliers[dim] ?? {};
    const entries = Object.entries(vals).filter(([, v]) => v !== 1);
    const values = new Map(entries.map(([id, v]) => [id, rn(v!, 2)]));
    if (dim === "koppen") return listByValue(values, id => renderKoppen(id as KoppenClass), "×");
    if (dim === "biome") return listByValue(values, renderBiome, "×");
    return listByValue(values, id => escapeHtml(getMultiplierEntityName(dim, id)), "×", ", ");
  };

  const renderMultiplierRow = (dim: MultiplierDimKey, label: string) => /*html*/ `
      <label class="ge-top" data-tip="${sentences(t("Production multiplier by {{dimension}}", { dimension: label.toLowerCase() }), MULTIPLIER_LEGEND)}">${label}</label>
      <span id="mSummary_${dim}" class="ge-summary">${multiplierSummary(dim)}</span>
      <button class="mEdit icon-pencil ge-edit ge-top" data-dim="${dim}" data-tip="${t("Edit {{dimension}} multipliers", { dimension: label })}"></button>`;

  const recipes: Record<number, number>[] = structuredClone(editedGood?.recipes ?? []); // Cancel drops them
  let icon = editedGood?.icon || "goods-unknown";
  let distribution = editedGood?.distribution ?? "";

  let dialog: HTMLElement;
  renderDialog();

  void Icons.retry(Goods.iconSet.id); // the previews resolve once the symbols land

  Dialog.open("goodEditor", {
    width: "36em",
    title: editedGood ? t("Edit good") : t("Add"),
    footer: economyWikiButton("goodEditorWiki"),
    buttons: [
      {
        label: t("Cancel"),
        onClick: () => {
          Dialog.close("goodEditor");
        }
      },
      {
        label: editedGood ? t("Apply") : t("Add"),
        onClick: () => {
          const errors: string[] = [];

          const name = ensureEl<HTMLInputElement>("newGoodName").value.trim();
          const tagsInput = ensureEl<HTMLInputElement>("newGoodTags").value.trim();
          const tags = Tags.parse(tagsInput);
          const value = +ensureEl<HTMLInputElement>("newGoodValue").value;
          const carriage = +ensureEl<HTMLInputElement>("newGoodCarriage").value;
          const development = +ensureEl<HTMLInputElement>("newGoodDevelopment").value;
          const deposits: [number, number] = [
            +ensureEl<HTMLInputElement>("newGoodDepositsMin").value,
            +ensureEl<HTMLInputElement>("newGoodDepositsMax").value
          ];
          const depositYield = +ensureEl<HTMLInputElement>("newGoodDepositYield").value;
          const clustering = +ensureEl<HTMLInputElement>("newGoodClustering").value;
          const unit = ensureEl<HTMLInputElement>("newGoodUnit").value.trim();
          const color = ensureEl<HTMLInputElement>("newGoodColor").value;

          if (!name) errors.push(t("Name is required"));
          if (!Number.isFinite(value) || value < 0) errors.push(t("Value must be a valid non-negative number"));
          if (!Number.isFinite(carriage) || carriage < 0)
            errors.push(t("Carriage price must be a valid non-negative number"));
          if (!Number.isInteger(development) || development < 0 || development > 100)
            errors.push(t("Development must be a whole number from 0 to 100"));
          if (deposits.some(count => !Number.isFinite(count) || count < 0) || deposits[0] > deposits[1])
            errors.push(t("Deposits must be a range of non-negative numbers, the minimum first"));
          if (!Number.isFinite(depositYield) || depositYield < 0)
            errors.push(t("Deposit yield must be a valid non-negative number"));
          if (!Number.isFinite(clustering) || clustering < 0 || clustering > 1)
            errors.push(t("Clustering must be a number from 0 to 1"));

          if (distribution) {
            try {
              const methods = Goods.getMethods();
              const allMethods = `{${Object.keys(methods).join(", ")}}`;
              new Function(allMethods, `return ${distribution}`)(methods);
            } catch (err) {
              errors.push(
                t("Distribution function is invalid: {{- error}}", { error: (err as Error).message || String(err) })
              );
            }
          }

          for (const recipe of recipes) {
            for (const [ingredientId, ingredientAmount] of Object.entries(recipe)) {
              const id = Number(ingredientId);
              const good = Goods.get(id);
              if (!good) errors.push(t("Recipe references unknown good id: {{- id}}", { id }));
              const amount = Number(ingredientAmount);
              if (Number.isNaN(amount) || !Number.isFinite(amount) || amount <= 0)
                errors.push(t("Invalid recipe amount for good {{- good}}", { good: good?.name }));
            }

            if (!Object.keys(recipe).length) errors.push(t("Each recipe must have at least one ingredient"));
          }

          ensureEl("newGoodError").textContent = errors.join(". ");
          if (errors.length) return;

          function buildFinalMultipliers(): Good["multipliers"] {
            const result: NonNullable<Good["multipliers"]> = {};
            for (const [dimKey, vals] of Object.entries(multipliers) as [
              MultiplierDimKey,
              Partial<Record<string, number>>
            ][]) {
              const nonDefault = Object.fromEntries(
                Object.entries(vals ?? {}).filter(([, v]) => v !== undefined && v !== 1)
              );
              if (Object.keys(nonDefault).length) result[dimKey] = nonDefault;
            }
            return Object.keys(result).length ? result : undefined;
          }

          if (editedGood) {
            const id = editedGood.i;
            const placementChanged =
              distribution !== (editedGood.distribution ?? "") ||
              String(distribution ? deposits : undefined) !== String(editedGood.deposits) ||
              clustering !== (editedGood.clustering ?? DEFAULT_CLUSTERING);
            Goods.rename(id, name);
            Goods.setTags(id, tags);
            Goods.setIcon(id, icon);
            Goods.recolor(id, color);
            Goods.setPrice(id, value);
            Goods.setCarriage(id, carriage);
            Goods.setDevelopment(id, development);
            Goods.setUnit(id, unit);
            Goods.setProduction(id, {
              deposits: distribution ? deposits : null, // nothing to place otherwise
              depositYield: distribution && depositYield !== 1 ? depositYield : null,
              clustering: distribution && clustering !== DEFAULT_CLUSTERING ? clustering : null,
              demandCoverage: demandCoverageState,
              multipliers: buildFinalMultipliers() ?? null,
              koppenOutput: Object.keys(koppenOutputState).length ? koppenOutputState : null,
              recipes: recipes.length ? recipes : null
            });
            editedGood.distribution = distribution || undefined; // code the user typed, checked above; never an operation

            Goods.sync();
            if (placementChanged) Goods.regeneratePlacement(editedGood.i);
            Layers.draw("markets", "goods", "trade");
            refreshEditors();
          } else {
            const getNextId = () => {
              // units keep a removed good's id for later maps: a new good must not answer to it
              const equipping = new Set(options.map.military.units.flatMap(unit => unit.goods ?? []));
              let nextId = options.map.goods.at(-1)?.i ?? 1;
              while (Goods.get(nextId) || equipping.has(nextId)) nextId++;
              return nextId;
            };

            const good: Good = {
              i: getNextId(),
              name,
              tags,
              icon,
              color,
              value,
              carriage,
              development: development || undefined,
              deposits: distribution ? deposits : undefined, // nothing to place otherwise
              depositYield: distribution && depositYield !== 1 ? depositYield : undefined,
              clustering: distribution && clustering !== DEFAULT_CLUSTERING ? clustering : undefined,
              unit,
              demandCoverage: demandCoverageState,
              multipliers: buildFinalMultipliers(),
              distribution: distribution || undefined,
              koppenOutput: Object.keys(koppenOutputState).length ? koppenOutputState : undefined,
              recipes: recipes.length ? recipes : undefined
            };
            Options.set(({ map }) => map.goods.push(good));
            Goods.regeneratePlacement(good.i);
          }

          toast(editedGood ? t("Good is updated") : t("Good is added"), "success");
          onUpdate?.();
          Dialog.close("goodEditor");
          if (editedGood) App.openEconomyRegeneration(["production"]);
        }
      }
    ]
  });
  bindEconomyWiki("goodEditorWiki");

  function renderDialog(): void {
    Dialog.destroy("goodEditor");
    ensureEl("dialogs").insertAdjacentHTML(
      "beforeend",
      /*html*/ `<div id="goodEditor" class="dialog">
    <style>
      .ge                 { display:flex; width:auto !important; flex-direction:column; gap:10px; max-height:72vh; overflow-y:auto; padding-right:2px; }
      .ge-section-title   { display:flex; align-items:center; justify-content:space-between; min-height:1.6em; font-weight:bold; text-transform:uppercase; font-size:.8em; letter-spacing:.06em; margin-bottom:6px; padding-bottom:3px; border-bottom:1px solid #666; }
      .ge-grid            { display:grid; grid-template-columns:9.5em minmax(0, 1fr) 1.8em; column-gap:.5em; row-gap:.35em; align-items:center; }
      .ge-grid > *        { min-width:0; }
      .ge-grid > label    { color:#555; }
      .ge-grid > .ge-top  { align-self:start; }
      .ge-field           { width:100%; box-sizing:border-box; }
      input.ge-num        { width:5em; }
      .ge-inline          { display:flex; flex-wrap:wrap; align-items:center; gap:.4em; }
      .ge-badge           { width:2em; height:2em; flex-shrink:0; }
      .ge-color           { width:2.4em; height:1.4em; padding:0; border:none; }
      .ge-edit            { justify-self:end; }
      .ge-summary         { line-height:1.35; }
      .ge-values          { display:grid; grid-template-columns:auto 1fr; gap:.15em .7em; }
      .ge-koppen          { display:inline-block; width:3.3em; } /* the codes line up in columns */
      .ge-biome           { display:inline-block; margin-right:.5em; }
      .ge-dist            { color:#555; line-height:1.35; }
      .ge-note            { color:#777; font-style:italic; font-size:.9em; }
      .ge-error           { color:#b20000; min-height:1.2em; }
      .ge-recipe-list     { display:flex; flex-direction:column; gap:.45em; }
      .ge-recipe          { border:1px solid #ccc; border-radius:3px; }
      .ge-recipe-head     { display:flex; align-items:center; justify-content:space-between; padding:.2em .3em; }
      .ge-recipe-actions  { display:flex; gap:.3em; }
      .ge-recipe-ings     { display:flex; flex-direction:column; gap:.2em; padding:.3em .4em; }
      .ge-recipe-ing      { display:grid; grid-template-columns:1fr 5em 1.5em; gap:.25em; align-items:center; }
    </style>

    <div class="ge">
      <div>
        <div class="ge-section-title">${t("General")}</div>
        <div class="ge-grid">
          <label for="newGoodName">${t("Name")}*</label>
          <input id="newGoodName" class="ge-field" value="${escapeHtml(editedGood?.name || "")}" />
          <span></span>

          <label for="newGoodTags">${t("Tags")}</label>
          <input id="newGoodTags" class="ge-field" value="${Tags.format(editedGood?.tags)}" placeholder="${t("comma separated")}" />
          <span></span>

          <label for="newGoodIconEdit">${t("Icon")}*</label>
          <span class="ge-inline">
            <svg class="ge-badge">
              <circle id="newGoodIconCircle" cx="50%" cy="50%" r="42%" fill="${editedGood?.color || "#ff5959"}" stroke="${Goods.getStroke(editedGood?.color || "#ff5959")}"/>
              <use id="newGoodIconPreview" href="${escapeHtml(Icons.href(icon))}" x="10%" y="10%" width="80%" height="80%"${goodIconLines()}/>
            </svg>
            <input id="newGoodColor" class="ge-color" type="color" data-tip="${t("Color")}" value="${editedGood?.color || "#ff5959"}" />
          </span>
          <button id="newGoodIconEdit" type="button" class="icon-pencil ge-edit" data-tip="${t("Select the good's icon")}"></button>

          <label for="newGoodValue" data-tip="${t("Price of one unit in {{money}}, the price markets start from", { money: getMoneyUnit() })}">${t("Base Price")}*</label>
          <span class="ge-inline"><input id="newGoodValue" class="ge-num" type="number" min="0" step="1" value="${editedGood?.value ?? 1}" /> 🟡</span>
          <span></span>

          <label for="newGoodCarriage" data-tip="${t("Carriage: price of one unit per decima ({{distance}})", { distance: getDistance(getDecima()) })}">${t("Carriage Price")}*</label>
          <span class="ge-inline"><input id="newGoodCarriage" class="ge-num" type="number" min="0" step="0.1" value="${editedGood?.carriage ?? DEFAULT_CARRIAGE}" /> 🟡</span>
          <span></span>

          <label for="newGoodDevelopment" data-tip="${t("The least development, 0–100, a land needs to produce the good; 0 for none")}">${t("Development")}</label>
          <span class="ge-inline"><input id="newGoodDevelopment" class="ge-num" type="number" min="0" max="100" step="1" value="${editedGood?.development ?? 0}" /> <span id="newGoodEra">${escapeHtml(eraLabel(editedGood?.development ?? 0))}</span></span>
          <span></span>

          <label for="newGoodUnit">${t("Unit")}</label>
          <input id="newGoodUnit" class="ge-field" placeholder="${t("e.g. wagon, barrel")}" value="${escapeHtml(editedGood?.unit || "")}" />
          <span></span>

          <label class="ge-top" data-tip="${t("Needs one unit covers. Click the pencil to edit")}">${t("Demand Coverage")}</label>
          <span id="demandCoverageSummary" class="ge-summary">${demandCoverageSummary()}</span>
          <button class="dcEdit icon-pencil ge-edit ge-top" data-tip="${t("Edit demand coverage")}"></button>
        </div>
      </div>

      <div>
        <div class="ge-section-title">${t("Raw Production")}</div>
        <div class="ge-grid">
          <label class="ge-top" data-tip="${t("For raw resources: sets the baseline production per Köppen class")}">${t("Rural production")}</label>
          <span id="koppenProductionSummary" class="ge-summary">${koppenOutputSummary()}</span>
          <button class="bpEdit icon-pencil ge-edit ge-top" data-tip="${t("Click to change")}"></button>

          <label class="ge-top" data-tip="${t("Where the raw good is produced")}">${t("Deposit distribution")}</label>
          <div id="newGoodDistribution" class="ge-dist" data-tip="${escapeHtml(distribution)}">${escapeHtml(interpretDistribution(distribution))}</div>
          <button id="newGoodDistributionEditor" class="icon-pencil ge-edit ge-top" data-tip="${t("Open the Distribution visual editor")}"></button>

          <label data-tip="${t("Deposits placed on the map, minimum to maximum")}">${t("Deposits")}</label>
          <span class="ge-inline">
            <input id="newGoodDepositsMin" class="ge-num" type="number" min="0" step="1" value="${editedGood?.deposits?.[0] ?? 1}" />
            –
            <input id="newGoodDepositsMax" class="ge-num" type="number" min="0" step="1" value="${editedGood?.deposits?.[1] ?? 2}" />
            ${t("on the map")}
          </span>
          <span></span>

          <label for="newGoodDepositYield" data-tip="${t("Multiplier on each deposit's output: below 1 for poorer deposits, above 1 for richer")}">${t("Deposit yield")}</label>
          <span class="ge-inline"><input id="newGoodDepositYield" class="ge-num" type="number" min="0" step="0.1" value="${editedGood?.depositYield ?? 1}" /> ×</span>
          <span></span>

          <label for="newGoodClustering" data-tip="${t("Chance a deposit lands beside the previous one: 0 scatters deposits, 1 keeps them in one patch")}">${t("Clustering")}</label>
          <input id="newGoodClustering" class="ge-num" type="number" min="0" max="1" step="0.1" value="${editedGood?.clustering ?? DEFAULT_CLUSTERING}" />
          <span></span>
        </div>
        <div id="newGoodRawNote" class="ge-note"></div>
      </div>

      <div>
        <div class="ge-section-title">
          <span data-tip="${t("Ingredients to make the good")}">${t("Recipes")}</span>
          <button id="newGoodAddRecipe" class="icon-plus" data-tip="${t("Add")}"></button>
        </div>
        <div id="newGoodRecipeList" class="ge-recipe-list"></div>
        <div id="newGoodRecipeNote" class="ge-note"></div>
      </div>

      <div>
        <div class="ge-section-title">
          <span data-tip="${sentences(t("Per-dimension production multipliers"), MULTIPLIER_LEGEND)}">${t("Multipliers")}</span>
        </div>
        <div class="ge-grid">
          ${renderMultiplierRow("cultureType", MULTIPLIER_LABELS.cultureType)}
          ${renderMultiplierRow("culture", MULTIPLIER_LABELS.culture)}
          ${renderMultiplierRow("state", MULTIPLIER_LABELS.state)}
          ${renderMultiplierRow("religion", MULTIPLIER_LABELS.religion)}
          ${renderMultiplierRow("koppen", MULTIPLIER_LABELS.koppen)}
          ${renderMultiplierRow("biome", MULTIPLIER_LABELS.biome)}
          ${renderMultiplierRow("zone", MULTIPLIER_LABELS.zone)}
        </div>
      </div>

      <div id="newGoodError" class="ge-error"></div>
    </div>
  </div>`
    );
    dialog = ensureEl("goodEditor");

    const recipeList = ensureEl("newGoodRecipeList");

    const defaultGoodId = options.map.goods[0]?.i ?? 0;
    const sortedGoods = [...options.map.goods].sort((a, b) => a.name.localeCompare(b.name));

    const isRawProductionEmpty = () => !Object.values(koppenOutputState).some(v => (v ?? 0) > 0) && !distribution;

    // a good is either gathered (raw) or made from recipes (manufactured)
    const updateTypeNotes = () => {
      const rawEmpty = isRawProductionEmpty();
      const recipesEmpty = recipes.length === 0;

      const recipeNote = findEl("newGoodRecipeNote");
      if (!recipeNote) return; // the editor closed before its popup applied
      recipeNote.textContent = t("This good is raw-only: gathered from the environment.");
      recipeNote.style.display = recipesEmpty && !rawEmpty ? "" : "none";

      const rawNote = ensureEl("newGoodRawNote");
      rawNote.textContent = t("This good is manufactured-only: made from recipes in burgs.");
      rawNote.style.display = rawEmpty && !recipesEmpty ? "" : "none";
    };

    const renderRecipes = () => {
      recipeList.innerHTML = recipes
        .map(
          (recipe, recipeIndex) => /*html*/ `
          <div class="recipeOption ge-recipe" data-recipe-index="${recipeIndex}" >
            <div class="ge-recipe-head">
              <span>${t("Recipe {{number}}", { number: recipeIndex + 1 })}</span>
              <div class="ge-recipe-actions">
                <span class="recipeAddIngredient icon-plus pointer" data-recipe-index="${recipeIndex}" data-tip="${t("Add")}"></span>
                <span class="recipeRemoveOption icon-trash-empty pointer" data-recipe-index="${recipeIndex}" data-tip="${t("Remove")}"></span>
              </div>
            </div>
            <div class="recipeIngredients ge-recipe-ings">
              ${Object.entries(recipe)
                .map(
                  ([ingredientId, amount], ingredientIndex) => /*html*/ `
                    <div class="ge-recipe-ing" data-recipe-index="${recipeIndex}" data-ingredient-index="${ingredientIndex}">
                      <select class="recipeGoodSelect" data-recipe-index="${recipeIndex}" data-ingredient-index="${ingredientIndex}">${sortedGoods.map(good => `<option value="${good.i}" ${good.i === Number(ingredientId) ? "selected" : ""}>${escapeHtml(good.name)}</option>`).join("")}</select>
                      <input class="recipeAmountInput" data-recipe-index="${recipeIndex}" data-ingredient-index="${ingredientIndex}" type="number" min="1" step="1" value="${amount}" />
                      <span class="recipeRemoveIngredient icon-trash-empty pointer" data-recipe-index="${recipeIndex}" data-ingredient-index="${ingredientIndex}" data-tip="${t("Remove")}" />
                    </div>`
                )
                .join("")}
            </div>
          </div>
        `
        )
        .join("");

      recipeList.querySelectorAll<HTMLSelectElement>(".recipeGoodSelect").forEach(select => {
        select.onchange = () => {
          const selectedGoodId = +select.value;
          const recipeIndex = +select.dataset.recipeIndex!;
          const ingredientIndex = +select.dataset.ingredientIndex!;
          const recipe = recipes[recipeIndex];

          const ingredientId = Number(Object.keys(recipe)[ingredientIndex]);
          const oldAmount = recipe[ingredientId];
          delete recipe[ingredientId];
          recipe[selectedGoodId] = oldAmount;
          renderRecipes();
        };
      });

      recipeList.querySelectorAll<HTMLInputElement>(".recipeAmountInput").forEach(input => {
        input.onchange = () => {
          const recipeIndex = +input.dataset.recipeIndex!;
          const ingredientIndex = +input.dataset.ingredientIndex!;
          const recipe = recipes[recipeIndex];
          const ingredientId = Number(Object.keys(recipe)[ingredientIndex]);
          recipe[ingredientId] = +input.value;
        };
      });

      recipeList.querySelectorAll<HTMLButtonElement>(".recipeAddIngredient").forEach(button => {
        button.onclick = event => {
          event.preventDefault();
          const recipeIndex = +button.dataset.recipeIndex!;
          const recipe = recipes[recipeIndex];
          const newIngredient = sortedGoods.find(good => !(good.i in recipe) && good.i !== editedGood?.i);
          if (!newIngredient) return;
          recipe[newIngredient.i] = 1;
          renderRecipes();
        };
      });

      recipeList.querySelectorAll<HTMLButtonElement>(".recipeRemoveIngredient").forEach(button => {
        button.onclick = event => {
          event.preventDefault();
          const recipeIndex = +button.dataset.recipeIndex!;
          const ingredientIndex = +button.dataset.ingredientIndex!;
          const recipe = recipes[recipeIndex];
          if (Object.keys(recipe).length > 1) {
            const ingredientId = Number(Object.keys(recipe)[ingredientIndex]);
            delete recipe[ingredientId];
            renderRecipes();
          }
        };
      });

      recipeList.querySelectorAll<HTMLButtonElement>(".recipeRemoveOption").forEach(button => {
        button.onclick = event => {
          event.preventDefault();
          const recipeIndex = +button.dataset.recipeIndex!;
          recipes.splice(recipeIndex, 1);
          renderRecipes();
        };
      });

      updateTypeNotes();
    };
    renderRecipes();

    dialog.querySelectorAll<HTMLButtonElement>(".mEdit").forEach(btn => {
      btn.addEventListener("click", () => {
        const dim = btn.dataset.dim as MultiplierDimKey;
        openMultiplierPopup(dim, multipliers[dim] ?? {}, values => {
          multipliers[dim] = values;
          const summaryEl = findEl(`mSummary_${dim}`);
          if (summaryEl) summaryEl.innerHTML = multiplierSummary(dim);
        });
      });
    });

    dialog.querySelector<HTMLButtonElement>(".dcEdit")!.addEventListener("click", () => {
      openDemandCoveragePopup({ ...demandCoverageState }, values => {
        (Object.keys(demandCoverageState) as DemandCategory[]).forEach(k => void delete demandCoverageState[k]);
        Object.assign(demandCoverageState, values);
        const summaryEl = findEl("demandCoverageSummary");
        if (summaryEl) summaryEl.textContent = demandCoverageSummary();
      });
    });

    dialog.querySelector<HTMLButtonElement>(".bpEdit")!.addEventListener("click", () => {
      openRuralProductionPopup({ ...koppenOutputState }, values => {
        for (const code of KOPPEN_CODES) delete koppenOutputState[code];
        Object.assign(koppenOutputState, values);
        const summaryEl = findEl("koppenProductionSummary");
        if (summaryEl) summaryEl.innerHTML = koppenOutputSummary();
        updateTypeNotes();
      });
    });

    ensureEl("newGoodAddRecipe").addEventListener("click", event => {
      event.preventDefault();
      recipes.push({ [defaultGoodId]: 1 });
      renderRecipes();
    });

    ensureEl("newGoodDistributionEditor").addEventListener("click", () => {
      Controllers.DistributionEditor.open((dist: string) => {
        distribution = dist.trim();
        const distEl = ensureEl("newGoodDistribution");
        distEl.textContent = interpretDistribution(distribution);
        distEl.dataset.tip = distribution;
        updateTypeNotes();
      }, distribution);
    });

    const setIcon = (id: string) => {
      icon = id;
      ensureEl("newGoodIconPreview").setAttribute("href", Icons.href(id));
    };
    ensureEl("newGoodIconEdit").onclick = () =>
      Controllers.IconPicker.open({
        current: icon,
        onPick: setIcon
      });

    const colorInput = ensureEl<HTMLInputElement>("newGoodColor");
    colorInput.oninput = () => {
      const circle = ensureEl("newGoodIconCircle");
      circle.setAttribute("fill", colorInput.value);
      circle.setAttribute("stroke", Goods.getStroke(colorInput.value));
    };

    const developmentInput = ensureEl<HTMLInputElement>("newGoodDevelopment");
    developmentInput.oninput = () => {
      ensureEl("newGoodEra").textContent = eraLabel(+developmentInput.value);
    };
  }
}

type MultiplierDimKey = "cultureType" | "culture" | "state" | "religion" | "koppen" | "biome" | "zone";

const MULTIPLIER_LEGEND = `1 = ${t("no effect")}, 0 = ${t("fully suppressed")}`;

const MULTIPLIER_LABELS: Record<MultiplierDimKey, string> = {
  cultureType: t("Culture type"),
  culture: t("Culture"),
  state: t("State"),
  religion: t("Religion"),
  koppen: t("Köppen"),
  biome: t("Biome"),
  zone: t("Zone")
};

function getMultiplierEntityName(dim: MultiplierDimKey, id: string): string {
  if (dim === "cultureType") return CULTURE_TYPE_LABELS[id] ?? id;
  if (dim === "culture") return pack.cultures[+id]?.name ?? `Culture ${id}`;
  if (dim === "state") return pack.states[+id]?.name ?? `State ${id}`;
  if (dim === "religion") return pack.religions[+id]?.name ?? `Religion ${id}`;
  if (dim === "biome") return options.map.biomes[+id]?.name ?? `Biome ${id}`;
  if (dim === "zone") return pack.zones.find(z => z.i === +id)?.name ?? `Zone ${id}`;
  return id;
}

const colorBox = (color: string) => `<fill-box fill="${escapeHtml(color)}" size=".8em" disabled></fill-box>`;

const renderKoppen = (code: KoppenClass) =>
  `<span class="ge-koppen" data-tip="${getKoppenLabel(code)}">${colorBox(KOPPEN_CLASSES[code].color)} ${code}</span>`;

function renderBiome(id: string): string {
  const name = getMultiplierEntityName("biome", id);
  return `<span class="ge-biome">${colorBox(options.map.biomes[+id]?.color ?? "")} ${escapeHtml(name)}</span>`;
}

/** A row for each value with the keys that share it, the highest value first */
function listByValue<K>(
  values: ReadonlyMap<K, number>,
  render: (key: K) => string,
  prefix = "",
  separator = " "
): string {
  if (!values.size) return t("None");
  const rows = Array.from(groupByValue(values))
    .sort(([a], [b]) => b - a)
    .map(([value, keys]) => `<b>${prefix}${value}</b><div>${keys.map(render).join(separator)}</div>`);
  return `<div class="ge-values">${rows.join("")}</div>`;
}

function openMultiplierPopup(
  dim: MultiplierDimKey,
  currentValues: Partial<Record<string, number>>,
  onApply: (values: Partial<Record<string, number>>) => void
) {
  type Entity = { id: string; name: string; color?: string };

  let entities: Entity[];
  let label: string;

  switch (dim) {
    case "cultureType":
      entities = CULTURE_TYPES.map(ct => ({ id: ct, name: CULTURE_TYPE_LABELS[ct] ?? ct }));
      label = MULTIPLIER_LABELS.cultureType;
      break;
    case "culture":
      entities = pack.cultures
        .filter(c => c.i && !c.removed)
        .map(c => ({ id: String(c.i), name: c.name, color: c.color }));
      label = MULTIPLIER_LABELS.culture;
      break;
    case "state":
      entities = pack.states
        .filter(s => s.i && !s.removed)
        .map(s => ({ id: String(s.i), name: s.fullName || s.name, color: s.color }));
      label = MULTIPLIER_LABELS.state;
      break;
    case "religion":
      entities = pack.religions
        .filter(r => r.i && !r.removed)
        .map(r => ({ id: String(r.i), name: r.name, color: r.color }));
      label = MULTIPLIER_LABELS.religion;
      break;
    case "koppen":
      entities = KOPPEN_CODES.map(code => ({
        id: code,
        name: getKoppenLabel(code),
        color: KOPPEN_CLASSES[code].color
      }));
      label = MULTIPLIER_LABELS.koppen;
      break;
    case "biome":
      entities = options.map.biomes
        .filter(b => !b.removed)
        .map(b => ({ id: String(b.i), name: b.name, color: b.color }));
      label = MULTIPLIER_LABELS.biome;
      break;
    case "zone":
      // zone colors are hatch pattern refs (url(#...)); fill-box renders them, a plain dot can't
      entities = pack.zones.map(z => ({ id: String(z.i), name: z.name, color: z.color }));
      label = MULTIPLIER_LABELS.zone;
      break;
  }

  entities.sort((a, b) => a.name.localeCompare(b.name));
  const rows = entities.map(entity => {
    const val = currentValues[entity.id] ?? 1;
    const box = `<fill-box fill="${entity.color || getRandomColor()}" size="1em" disabled data-tip="${escapeHtml(entity.name)}"></fill-box>`;
    return `${box}<span>${escapeHtml(entity.name)}</span><input type="number" class="mPopupInput" data-id="${entity.id}" min="0" step="0.1" style="width:5em;" value="${val}" />`;
  });

  const popupEl = document.createElement("div");
  const body = rows.length
    ? `<div style="display:grid; grid-template-columns:auto 1fr 5em; gap:.3em .5em; align-items:center;">${rows.join("")}</div>`
    : `<div style="color:#777; font-style:italic;">${t("No options available")}</div>`;
  popupEl.innerHTML = `<div style="max-height:320px; overflow-y:auto; padding:.2em;">${body}</div>`;

  Dialog.message({
    id: "goodMultipliers",
    message: popupEl,
    title: t("{{- dimension}} multipliers", { dimension: label }),
    width: "22em",
    buttons: [
      { label: t("Cancel") },
      {
        label: t("Apply"),
        onClick: () => {
          const inputs = Array.from(popupEl.querySelectorAll<HTMLInputElement>(".mPopupInput"));
          const result: Partial<Record<string, number>> = {};
          for (const input of inputs) {
            const id = input.dataset.id!;
            const v = Number(input.value);
            if (Number.isFinite(v) && v >= 0 && v !== 1) result[id] = v;
          }
          onApply(result);
        }
      }
    ]
  });
}

function openDemandCoveragePopup(
  currentValues: Partial<Record<DemandCategory, number>>,
  onApply: (values: Partial<Record<DemandCategory, number>>) => void
) {
  const rows = DEMAND_PRIORITY.map(cat => {
    const val = currentValues[cat] ?? 0;
    return `<span>${DEMAND_CATEGORY_ICONS[cat]} ${capitalize(DEMAND_CATEGORY_LABELS[cat])}</span><input type="number" class="dcPopupInput" data-cat="${cat}" min="0" step="0.05" style="width:5em;" value="${val}" />`;
  }).join("");

  const popupEl = document.createElement("div");
  popupEl.innerHTML = `<div style="display:grid;grid-template-columns:1fr 5em;gap:.3em .5em;align-items:center;padding:.2em;">${rows}</div>`;

  Dialog.message({
    id: "goodDemandCoverage",
    message: popupEl,
    title: t("Demand Coverage"),
    width: "18em",
    buttons: [
      { label: t("Cancel") },
      {
        label: t("Apply"),
        onClick: () => {
          const result: Partial<Record<DemandCategory, number>> = {};
          popupEl.querySelectorAll<HTMLInputElement>(".dcPopupInput").forEach(input => {
            const cat = input.dataset.cat as DemandCategory;
            const v = Number(input.value);
            if (Number.isFinite(v) && v > 0) result[cat] = v;
          });
          onApply(result);
        }
      }
    ]
  });
}

const getKoppenLabel = (code: KoppenClass) => `${code}: ${KOPPEN_CLASSES[code].name}`;

function openRuralProductionPopup(
  currentValues: Partial<Record<KoppenClass, number>>,
  onApply: (values: Partial<Record<KoppenClass, number>>) => void
) {
  const rows = KOPPEN_CODES.map(code => {
    const val = currentValues[code] ?? 0;
    return `${colorBox(KOPPEN_CLASSES[code].color)}<span>${getKoppenLabel(code)}</span><input type="number" class="bpPopupInput" data-id="${code}" min="0" step="0.01" style="width:5em;" value="${val}" />`;
  }).join("");

  const popupEl = document.createElement("div");
  popupEl.innerHTML = `<div style="max-height:320px;overflow-y:auto;padding:.2em;"><div style="display:grid;grid-template-columns:auto 1fr 5em;gap:.3em .5em;align-items:center;">${rows}</div></div>`;

  Dialog.message({
    id: "goodRuralProduction",
    message: popupEl,
    title: t("Rural production"),
    width: "22em",
    buttons: [
      { label: t("Cancel") },
      {
        label: t("Apply"),
        onClick: () => {
          const result: Partial<Record<KoppenClass, number>> = {};
          popupEl.querySelectorAll<HTMLInputElement>(".bpPopupInput").forEach(input => {
            const v = Number(input.value);
            if (Number.isFinite(v) && v > 0) result[input.dataset.id as KoppenClass] = v;
          });
          onApply(result);
        }
      }
    ]
  });
}

export const GoodEditor = { open };
