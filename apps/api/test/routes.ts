import 'reflect-metadata';
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../src/auth/auth.decorators';

/** The app's routes, read from the Nest metadata (used by route-permissions and robustness tests). */
type Class = new (...args: never[]) => unknown;

/** Every controller reachable from AppModule. */
function controllers(module: unknown, seen = new Set<unknown>()): Class[] {
  const target = (module as { module?: unknown })?.module ?? module;
  if (!target || seen.has(target)) return [];
  seen.add(target);
  const own = (Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, target as object) ?? []) as Class[];
  const imports = (Reflect.getMetadata(MODULE_METADATA.IMPORTS, target as object) ?? []) as unknown[];
  return [...own, ...imports.flatMap((m) => controllers(m, seen))];
}

/** "GET /sales/bookings/:id" for every route, with its access rule. */
export function routes() {
  return controllers(AppModule).flatMap((controller) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller) ?? '');
    const proto = controller.prototype as Record<string, unknown>;
    return Object.getOwnPropertyNames(proto)
      .filter((name) => name !== 'constructor' && Reflect.hasMetadata(PATH_METADATA, proto[name] as object))
      .map((name) => {
        const handler = proto[name] as object;
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
        const path = String(Reflect.getMetadata(PATH_METADATA, handler));
        const pick = <T>(key: string) => (Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, controller)) as T | undefined;
        return {
          route: `${method} /${[base, path].filter((p) => p && p !== '/').join('/')}`,
          isPublic: pick<boolean>(IS_PUBLIC_KEY) === true,
          permissions: pick<string[]>(PERMISSIONS_KEY) ?? [],
        };
      });
  });
}
