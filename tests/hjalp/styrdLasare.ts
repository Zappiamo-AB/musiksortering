// En taggläsare där testet bestämmer när varje läsning är klar, så att läsningar som pågår samtidigt
// kan prövas utan riktig tid (T167, R15 punkt 3 i specs/002-sortering).
import type { Taggar } from "../../src/sortering/doman/taggar.ts";
import type { FilAttLasa, Tagglasare } from "../../src/sortering/tillampning/portar.ts";
import { taggarna } from "./sortering.ts";

/** Väntar tills allt som kan köras utan ett nytt svar från läsaren har körts. */
export const tillsDetArLugnt = (): Promise<void> =>
  new Promise((klart) => {
    setImmediate(klart);
  });

type Lasningen = ReturnType<typeof Promise.withResolvers<Taggar | null>>;

export class StyrdLasare implements Tagglasare {
  /** Id för filerna vars läsning har börjat, i ordning. */
  readonly paborjade: string[] = [];
  /** Det största antalet läsningar som har pågått samtidigt. */
  flest = 0;
  readonly #pagar = new Map<string, Lasningen>();
  readonly #signaler = new Map<string, AbortSignal | undefined>();

  readonly las = ({ id }: FilAttLasa, signal?: AbortSignal): Promise<Taggar | null> => {
    const lasningen = Promise.withResolvers<Taggar | null>();
    this.#signaler.set(id, signal);
    this.paborjade.push(id);
    this.#pagar.set(id, lasningen);
    this.flest = Math.max(this.flest, this.#pagar.size);
    return lasningen.promise;
  };

  /** Läsningen är klar. Utan taggar får filen en egen titel, så att den inte krockar med andra. */
  klar(id: string, taggar: Taggar | null = taggarna({ titel: id })): Promise<void> {
    this.#avsluta(id).resolve(taggar);
    return tillsDetArLugnt();
  }

  /** Läsningen misslyckas med felet. */
  misslyckas(id: string, felet: Error): Promise<void> {
    this.#avsluta(id).reject(felet);
    return tillsDetArLugnt();
  }

  /** Om läsningen av filen är avbruten, eller undefined när den inte fick någon signal. */
  avbruten(id: string): boolean | undefined {
    return this.#signaler.get(id)?.aborted;
  }

  /** Avslutar läsningarna en i taget tills ingen pågår, alltid den som började sist. */
  async resten(): Promise<void> {
    for (let id = this.#sista(); id !== undefined; id = this.#sista()) {
      await this.klar(id);
    }
  }

  #sista(): string | undefined {
    return [...this.#pagar.keys()].at(-1);
  }

  #avsluta(id: string): Lasningen {
    const lasningen = this.#pagar.get(id);
    if (lasningen === undefined) {
      throw new Error(`läsningen av ${id} pågår inte`);
    }
    this.#pagar.delete(id);
    return lasningen;
  }
}
