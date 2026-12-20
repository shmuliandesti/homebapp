// Types for the original Home Base server code (homebase-worker.server.js), kept as plain JavaScript.
export interface HomeBaseStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}
export interface HomeBaseEnv {
  DATA: HomeBaseStore;
  ASSETS: { fetch(request: Request): Promise<Response> };
}
declare const worker: { fetch(request: Request, env: HomeBaseEnv): Promise<Response> };
export default worker;
