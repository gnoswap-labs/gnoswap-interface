import BigNumber from "bignumber.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { GNS_TOKEN, XGNS_TOKEN } from "@common/values/token-constant";
import Badge, { BADGE_TYPE } from "@components/common/badge/Badge";
import Button, { ButtonHierarchy } from "@components/common/button/Button";
import IconClose from "@components/common/icons/IconCancel";
import IconInfo from "@components/common/icons/IconInfo";
import LoadingSpinner from "@components/common/loading-spinner/LoadingSpinner";
import Tooltip from "@components/common/tooltip/Tooltip";
import withLocalModal from "@components/hoc/with-local-modal";
import { useWindowSize } from "@hooks/common/use-window-size";
import { nullProposalDetailsInfo, nullUserVotingInfo, PROPOSAL_TYPE } from "@repositories/governance";
import { DEVICE_TYPE } from "@styles/media";
import { useGetProposalDetails } from "@query/governance";
import { isQuorumReached } from "@utils/governance-utils";
import { makeDisplayTokenAmountString } from "@utils/token-utils";

import StatusBadge from "../../status-badge/StatusBadge";
import TokenChip from "../../token-chip/TokenChip";
import TypeBadge from "../../type-badge/TypeBadge";
import VotingProgressBar from "../../voting-progress-bar/VotingProgressBar";
import VoteButtons from "./VoteButtons";
import VoteCtaButton from "./VoteCtaButton";
import IconPassed from "@components/common/icons/IconPassed";
import { ProposalTooltipContent } from "../../voting-progress-bar/VotingProgressBar.styles";

import {
  ModalHeaderWrapper,
  ModalQuorum,
  ProposalContentWrapper,
  ProposalErrorWrapper,
  ViewProposalModalWrapper,
  VotingPowerTooltipContent,
  VotingPowerWrapper,
} from "./ViewProposalModal.styles";
import { safeParseTime } from "@utils/time.utils";

export interface ViewProposalModalProps {
  address: string;
  proposalId: number;
  breakpoint: DEVICE_TYPE;
  setIsModalOpen: (isOpen: boolean) => void;
  isConnected: boolean;
  isSwitchNetwork: boolean;
  getTooltipTextI18nKey: (status: string, isMajorityVoted: boolean, yesAtLeastNo: boolean) => string;
  connectWallet: () => void;
  switchNetwork: () => void;
  voteProposal: (proposalId: number, voteYes: boolean) => void;
}

const ViewProposalModal: React.FC<ViewProposalModalProps> = ({
  address,
  proposalId,
  breakpoint,
  setIsModalOpen,
  isSwitchNetwork,
  isConnected,
  getTooltipTextI18nKey,
  connectWallet,
  switchNetwork,
  voteProposal,
}) => {
  const setIsModalOpenRef = useRef(setIsModalOpen);
  setIsModalOpenRef.current = setIsModalOpen;
  const Modal = useMemo(
    () =>
      withLocalModal(ViewProposalModalWrapper, (isOpen: boolean) => {
        if (!isOpen) setIsModalOpenRef.current(false);
      }),
    [],
  );

  const { data, isLoading, isPreviousData, isError, refetch } = useGetProposalDetails({ proposalId, address });

  // Close the modal only for a confirmed missing proposal (e.g. an invalid URL hash),
  // never for a failed request, so a valid deep link survives a transient error.
  useEffect(() => {
    if (isLoading || isPreviousData || isError || !data) return;
    if (!data.proposal?.id) setIsModalOpen(false);
  }, [data, isLoading, isPreviousData, isError]);

  const proposalDetail = useMemo(() => {
    if (!data?.proposal) return nullProposalDetailsInfo.proposal;
    return data.proposal;
  }, [data]);

  const proposalDetailContent = useMemo(() => {
    return proposalDetail.content;
  }, [proposalDetail]);

  const { userVotingInfo = nullUserVotingInfo } = proposalDetail;
  const { yesVotingWeight, noVotingWeight, quorumAmount } = proposalDetail.votingInfo;
  const yes = BigNumber(yesVotingWeight || "0").shiftedBy(-XGNS_TOKEN.decimals);
  const no = BigNumber(noVotingWeight || "0").shiftedBy(-XGNS_TOKEN.decimals);
  const quorum = BigNumber(quorumAmount || "0").shiftedBy(-XGNS_TOKEN.decimals);

  const { t } = useTranslation();
  const { isMobile } = useWindowSize();
  const [selectedVote, setSelectedVote] = useState(userVotingInfo?.voteType || "");

  const hasVoted = yes.isGreaterThan(0) || no.isGreaterThan(0);

  const isMajorityVoted = useMemo(() => {
    return isQuorumReached(proposalDetail.votingInfo);
  }, [proposalDetail.votingInfo]);

  const voteTotal = proposalDetail.status === "CANCELLED" ? BigNumber(0) : yes.plus(no);
  const proposalUserVotingWeight = BigNumber(proposalDetail.userVotingWeight || "0");
  const tooltipTextI18nKey = getTooltipTextI18nKey(
    proposalDetail.status,
    isMajorityVoted,
    proposalDetail.status === "CANCELLED" || yes.isGreaterThanOrEqualTo(no),
  );

  if (!proposalDetail) return null;

  const hasVoteButton = ["UPCOMING", "ACTIVE"].includes(proposalDetail.status);

  // `keepPreviousData` holds the previously opened proposal, so the retained detail
  // must never be rendered as the requested one.
  const hasRequestedDetail = !!data && !isPreviousData;

  // A failing background refetch keeps the loaded proposal on screen; only a request
  // that never produced the requested detail falls back to the error state.
  if (isError && !hasRequestedDetail) {
    return <ErrorModal onClose={() => setIsModalOpen(false)} onRetry={() => refetch()} />;
  }

  if (isLoading || isPreviousData) {
    return <LoadingModal onClose={() => setIsModalOpen(false)} />;
  }

  return (
    <Modal>
      <div className="modal-body">
        <ModalHeaderWrapper>
          <div className="header">
            <div className="title">
              <span>{`#${proposalDetail.id} ${proposalDetail.title}`}</span>
              {breakpoint !== DEVICE_TYPE.MOBILE && (
                <>
                  <TypeBadge type={proposalDetail.proposalType} />
                  {proposalDetail.status === "EXPIRED" && (
                    <Badge
                      className="proposal-badge"
                      type={BADGE_TYPE.DARK_DEFAULT}
                      text={t("Governance:proposal.status.expired")}
                    />
                  )}
                  {proposalDetail.status === "EXECUTED" && (
                    <Badge
                      className="proposal-badge"
                      type={BADGE_TYPE.DARK_DEFAULT}
                      text={t("Governance:proposal.status.executed")}
                    />
                  )}
                </>
              )}
            </div>
            <div className="close-wrap" onClick={() => setIsModalOpen(false)}>
              <IconClose className="close-icon" />
            </div>
          </div>
          {breakpoint === DEVICE_TYPE.MOBILE && (
            <div className="mobile-badges">
              <TypeBadge type={proposalDetail.proposalType} />
              {proposalDetail.status === "EXPIRED" && (
                <Badge
                  className="proposal-badge"
                  type={BADGE_TYPE.DARK_DEFAULT}
                  text={t("Governance:proposal.status.expired")}
                />
              )}
              {proposalDetail.status === "EXECUTED" && (
                <Badge
                  className="proposal-badge"
                  type={BADGE_TYPE.DARK_DEFAULT}
                  text={t("Governance:proposal.status.executed")}
                />
              )}
            </div>
          )}
          <div className="active-wrapper">
            <StatusBadge
              breakpoint={breakpoint}
              status={proposalDetail.status}
              time={safeParseTime(proposalDetail.statusTime)}
              executableTime={
                proposalDetail.proposalType !== PROPOSAL_TYPE.PROPOSAL_TEXT
                  ? safeParseTime(proposalDetail.executableTime)
                  : null
              }
              twoline={false}
            />
          </div>
        </ModalHeaderWrapper>
        <ProposalContentWrapper
          style={{
            maxHeight: hasVoteButton ? (isMobile ? "368px" : "329px") : isMobile ? "499px" : "486px",
          }}
        >
          <div className="content">
            {proposalDetail.proposalType === PROPOSAL_TYPE.PROPOSAL_COMMUNITY_POOL_SPEND && (
              <>
                <div className="variable">
                  <div className="variable-type">{t("Governance:detailModal.content.recipient")}</div>
                  {proposalDetailContent.recipient}
                </div>
                <div className="variable">
                  <div className="variable-type">{t("Governance:detailModal.content.amount")}</div>
                  {makeDisplayTokenAmountString(GNS_TOKEN, proposalDetailContent.amount)} {GNS_TOKEN.symbol}
                </div>
              </>
            )}
            {proposalDetail.proposalType === PROPOSAL_TYPE.PROPOSAL_PARAMETER_CHANGE && (
              <div className="variable">
                <div className="variable-type">{t("Governance:detailModal.content.change")}</div>
                {proposalDetailContent.parameters.map(item => (
                  <>
                    {`Pkg Path: ${item.pkgPath}, Func: ${item.func}, Params: ${item.param}`}
                    <br />
                  </>
                ))}
              </div>
            )}
            <ReactMarkdown remarkPlugins={[remarkGfm]} className="markdown-style">
              {`${proposalDetailContent.description.replaceAll("\\n", "\n")}`}
            </ReactMarkdown>
          </div>
        </ProposalContentWrapper>
        <ModalQuorum>
          <div className="quorum-header">
            <span>{t("Governance:detailModal.quorum")}</span>
            <div className="progress-value">
              <Tooltip
                placement="top"
                forcedClose={!hasVoted}
                FloatingContent={
                  <ProposalTooltipContent>
                    <Trans ns="Governance" components={{ br: <br /> }} i18nKey={tooltipTextI18nKey} />
                  </ProposalTooltipContent>
                }
              >
                <span className={isMajorityVoted ? "passed" : ""}>
                  {isMajorityVoted && <IconPassed />}
                  {voteTotal.decimalPlaces(3).toFormat()}
                </span>
              </Tooltip>
              /<div>{quorum.decimalPlaces(3).toFormat()}</div>
            </div>
          </div>
          <VotingProgressBar
            yes={yes}
            no={no}
            max={quorum}
            isMajorityVoted={isMajorityVoted}
            hideNumber
          />
        </ModalQuorum>
        <VoteButtons
          breakpoint={breakpoint}
          votedType={userVotingInfo.voteType || ""}
          isVoted={userVotingInfo.isVoted}
          isClickable={proposalDetail.status === "ACTIVE"}
          yesCount={yes.toFormat(0)}
          noCount={no.toFormat(0)}
          selectedVote={selectedVote}
          setSelectedVote={setSelectedVote}
        />
        {hasVoteButton && (
          <>
            <VotingPowerWrapper>
              <span className="title-wrapper">
                {t("Governance:detailModal.votingWeight")}
                <Tooltip
                  placement="top"
                  FloatingContent={
                    <VotingPowerTooltipContent>{t("Governance:detailModal.tooltip.votingWeight")}</VotingPowerTooltipContent>
                  }
                >
                  <IconInfo className="tooltip-icon" size={20} />
                </Tooltip>
              </span>
              <div>
                <div className="power-value">
                  {proposalUserVotingWeight.shiftedBy(-XGNS_TOKEN.decimals).decimalPlaces(3).toFormat()}
                </div>
                <TokenChip tokenInfo={XGNS_TOKEN} />
              </div>
            </VotingPowerWrapper>
            <VoteCtaButton
              breakpoint={breakpoint}
              isWalletConnected={isConnected}
              isSwitchNetwork={isSwitchNetwork}
              voteType={userVotingInfo.voteType}
              voteWeigth={userVotingInfo.votingWeight}
              hasVotingWeight={proposalUserVotingWeight.isGreaterThan(0)}
              status={proposalDetail.status}
              selectedVote={selectedVote}
              handleVote={() => {
                voteProposal(proposalDetail.id, selectedVote === "YES");
                setIsModalOpen(false);
              }}
              connectWallet={connectWallet}
              switchNetwork={switchNetwork}
            />
          </>
        )}
      </div>
    </Modal>
  );
};

export default ViewProposalModal;

interface StatusModalProps {
  onClose: () => void;
  children: React.ReactNode;
}

const StatusModal = ({ onClose, children }: StatusModalProps) => {
  const Modal = useMemo(
    () =>
      withLocalModal(ViewProposalModalWrapper, (isOpen: boolean) => {
        if (!isOpen) onClose();
      }),
    [onClose],
  );

  return (
    <Modal>
      <div className="modal-body">
        <ModalHeaderWrapper>
          <div className="header">
            <div />
            <div className="close-wrap" onClick={onClose}>
              <IconClose className="close-icon" />
            </div>
          </div>
        </ModalHeaderWrapper>
        <ProposalContentWrapper
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            maxHeight: "100%",
          }}
        >
          {children}
        </ProposalContentWrapper>
      </div>
    </Modal>
  );
};

interface LoadingModalProps {
  onClose: () => void;
}

const LoadingModal = ({ onClose }: LoadingModalProps) => (
  <StatusModal onClose={onClose}>
    <div className="animation">
      <LoadingSpinner />
    </div>
  </StatusModal>
);

interface ErrorModalProps {
  onClose: () => void;
  onRetry: () => void;
}

const ErrorModal = ({ onClose, onRetry }: ErrorModalProps) => {
  const { t } = useTranslation();

  return (
    <StatusModal onClose={onClose}>
      <ProposalErrorWrapper>
        <p className="message">{t("Error:issues")}</p>
        <Button
          text={t("Governance:detailModal.btn.tryAgain")}
          onClick={onRetry}
          style={{ hierarchy: ButtonHierarchy.Primary, height: 41, padding: "10px 16px", fontType: "body9" }}
        />
      </ProposalErrorWrapper>
    </StatusModal>
  );
};
