// Legend boxes: the titled color keys editors put on the map. The legend layer draws them
import { Options } from "@/model/options/options-model";
import type { LegendItem, LegendPosition } from "@/types/legend";

class LegendsModule {
  initiate(): void {
    pack.legends = [];
  }

  has(name: string): boolean {
    return pack.legends.some(legend => legend.name === name);
  }

  /** Add the named box, or replace the items of the box already there */
  set(name: string, items: LegendItem[]): void {
    const legend = pack.legends.find(legend => legend.name === name);
    if (legend) legend.items = items;
    else pack.legends.push({ name, items });
  }

  remove(name: string): void {
    pack.legends = pack.legends.filter(legend => legend.name !== name);
    this.releasePositions([name]);
  }

  /** Where the box sits: this browser's own, never saved with the map */
  getPosition(name: string): LegendPosition | undefined {
    return options.app.legends[name];
  }

  setPosition(name: string, position: LegendPosition): void {
    Options.set(({ app }) => (app.legends[name] = position));
  }

  /** Forget where auto-placed boxes sit, so the next ones can have their slots; a dragged box keeps its spot */
  releasePositions(names = Object.keys(options.app.legends)): void {
    Options.set(({ app }) => {
      for (const name of names) if (!app.legends[name]?.dragged) delete app.legends[name];
    });
  }
}

export const Legends = new LegendsModule();
