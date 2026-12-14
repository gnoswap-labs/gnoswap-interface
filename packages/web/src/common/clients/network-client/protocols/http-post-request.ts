import { HttpResponse } from "./http-response";

export interface HttpPostRequestParam<T> {
  url: string;
  body?: T;
  auth?: boolean;
  responseParser?: (body: string) => unknown;
}

export interface HttpPostRequest {
  post: <T, R>(params: HttpPostRequestParam<T>) => Promise<HttpResponse<R>>;
}
