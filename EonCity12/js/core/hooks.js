// core/hooks.js — late binding for calls into modules that load later.
// A module that is imported early cannot statically import a later one without changing the
// start-up order, so it calls hooks.<name>(…) instead. Each later module registers its names with
// defineHooks({ get name() { return name; } }) — getters, so values are always live.
export const hooks = {};
export function defineHooks(obj) { Object.defineProperties(hooks, Object.getOwnPropertyDescriptors(obj)); }
