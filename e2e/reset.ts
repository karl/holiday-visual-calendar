import { reset } from "./blob";

export function action() {
  return new Response(reset());
}
