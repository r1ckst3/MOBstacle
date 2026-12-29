// Typ zum Klassen-System in server/js/lib/class.js (John Resig). Nur Typen, zur Laufzeit nicht geladen.
type Extendable = {
    extend<P extends object>(prop: P): {new (): P; extend: Extendable['extend']};
};
export declare const Class: Extendable;
