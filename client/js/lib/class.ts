/* Simple JavaScript Inheritance
 * By John Resig http://ejohn.org/
 * MIT Licensed.
 */
// Inspired by base2 and Prototype
// Die Mitglieder einer Klasse beschreibt ein eigenes Interface: `extend<Typ, Argumente>({...})`.
// Methoden bekommen Parameter und `this` aus dem Interface. `_super` bleibt ungeprueft:
// Welche Methode gemeint ist, haengt vom Aufrufort ab.
type Body<U, B extends unknown[]> = Partial<Omit<U, 'init'>> & {init?: (...args: B) => void}
    & ThisType<U & {_super(...args: unknown[]): void}>;

export interface ClassType<T, A extends unknown[] = []> {
    new (...args: A): T;
    prototype: T;
    extend<U, B extends unknown[] = []>(prop: Body<U, B>): ClassType<U, B>;
}

type Method = (this: Instance, ...args: unknown[]) => unknown;
interface Instance {[name: string]: unknown; _super?: unknown; init?: Method}
interface Constructor {
    new (): Instance;
    prototype: Instance;
    extend: typeof extend;
}

// Steht nur im Testmuster fuer fnTest und wird nie ausgefuehrt.
declare const xyz: unknown;

var initializing = false, fnTest = /xyz/.test((function(){xyz;}) as unknown as string) ? /\b_super\b/ : /.*/;

// The base Class implementation (does nothing)
var Base = function() {} as unknown as Constructor;

// Create a new Class that inherits from this class
var extend = function(this: Constructor, prop: Record<string, unknown>): Constructor {
    var _super = this.prototype;

    // Instantiate a base class (but only create the instance,
    // don't run the init constructor)
    initializing = true;
    var prototype = new this();
    initializing = false;

    // Copy the properties over onto the new prototype
    for (var name in prop) {
        // Check if we're overwriting an existing function
        prototype[name] = typeof prop[name] == "function" &&
            typeof _super[name] == "function" && fnTest.test(prop[name] as string) ?
            (function(name, fn){
                return function(this: Instance) {
                    var tmp = this._super;

                    // Add a new ._super() method that is the same method
                    // but on the super-class
                    this._super = _super[name];

                    // The method only need to be bound temporarily, so we
                    // remove it when we're done executing
                    var ret = fn.apply(this, arguments as unknown as unknown[]);
                    this._super = tmp;

                    return ret;
                };
            })(name, prop[name] as Method) :
            prop[name];
    }

    // The dummy class constructor
    var Class = function (this: Instance) {
        // All construction is actually done in the init method
        if ( !initializing && this.init )
            this.init.apply(this, arguments as unknown as unknown[]);
    } as unknown as Constructor;

    // Populate our constructed prototype object
    Class.prototype = prototype;

    // Enforce the constructor to be what we expect
    Class.prototype.constructor = Class;

    // And make this class extendable
    Class.extend = extend;

    return Class;
};

Base.extend = extend;

export default Base as unknown as ClassType<object>;
