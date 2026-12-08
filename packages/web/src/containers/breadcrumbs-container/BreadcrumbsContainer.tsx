import React from "react";
import Breadcrumbs from "@components/common/breadcrumbs/Breadcrumbs";
import useRouter from "@hooks/common/use-custom-router";
import { pulseSkeletonStyle } from "@constants/skeleton.constant";
import { ITokenResponse } from "@repositories/token";

export type BreadcrumbTypes = "TOKEN_SYMBOL" | "LAUNCHPAD" | "OTHERs";
export interface Steps {
  title: string;
  path?: string;
  options?: {
    type?: BreadcrumbTypes;
    token?: ITokenResponse;
  };
}

interface Props {
  listBreadcrumb: Steps[];
  isLoading?: boolean;
  w?: string;
}

const BreadcrumbsContainer: React.FC<Props> = ({ listBreadcrumb, isLoading, w = "200px" }) => {
  const router = useRouter();

  const onClickPath = (path: string) => {
    router.push(path);
  };

  if (isLoading) {
    return <div css={pulseSkeletonStyle({ w: w, h: 26 })} />;
  }

  return <Breadcrumbs steps={listBreadcrumb} onClickPath={onClickPath} />;
};

export default BreadcrumbsContainer;
