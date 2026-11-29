import { Button, DeyloomIcons, Skeleton } from "@deyloom/react";
import { pollDefinitionSchema, type PollOptionDefinition, type PollView } from "@malsa/shared";
import { useEffect, useId, useState } from "react";
import { useLocation } from "react-router-dom";
import { CinematicLink } from "../../cinematic/CinematicLink";
import { ApiError } from "../../lib/api";
import { useMe, usePoll, useVotePoll } from "../../lib/hooks";
import { cn } from "../../lib/format";

interface PollEmbedProps {
  source: string;
  preview?: boolean;
}

function readDefinition(source: string) {
  try {
    const parsed = pollDefinitionSchema.safeParse(JSON.parse(source));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function selectedFromView(view: PollView | undefined): string[] {
  return view?.options.filter((option) => option.selected).map((option) => option.key) ?? [];
}

export function PollEmbed({ source, preview = false }: PollEmbedProps) {
  const definition = readDefinition(source);
  const titleId = useId();
  const location = useLocation();
  const { data: me } = useMe();
  const viewerId = me?.id ?? null;
  const pollQuery = usePoll(definition?.key, viewerId);
  const vote = useVotePoll(definition?.key ?? "", viewerId);
  const [selected, setSelected] = useState<string[]>([]);
  const [voteError, setVoteError] = useState("");

  const view = pollQuery.data;
  const localFallback =
    !view &&
    pollQuery.error instanceof ApiError &&
    pollQuery.error.status === 404;
  const loadFailed =
    !view &&
    !!pollQuery.error &&
    !(pollQuery.error instanceof ApiError && pollQuery.error.status === 404);
  const optionList: PollOptionDefinition[] =
    view?.options ?? definition?.options ?? [];
  const resultsVisible = Boolean(view?.resultsVisible);
  const hasVoted = Boolean(view?.hasVoted);
  const canVote =
    !preview &&
    Boolean(me) &&
    Boolean(view?.canVote) &&
    !localFallback &&
    !loadFailed;
  const disableInputs = !canVote;

  useEffect(() => {
    if (view) setSelected(selectedFromView(view));
  }, [view]);

  useEffect(() => {
    if (!definition) setSelected([]);
  }, [definition]);

  if (!definition) {
    return (
      <div className="poll-embed poll-embed--invalid" role="note">
        <span className="poll-embed__kicker">POLL // INVALID</span>
        <p>投票块的配置格式有误，保存文章前请检查 poll 代码块。</p>
      </div>
    );
  }

  const toggleOption = (key: string) => {
    if (disableInputs) return;
    if (definition.allowMultiple) {
      setSelected((previous) =>
        previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key],
      );
    } else {
      setSelected([key]);
    }
  };

  const submit = () => {
    if (!canVote || selected.length === 0) return;
    setVoteError("");
    vote.mutate(selected, {
      onSuccess: () => setVoteError(""),
      onError: (error) => {
        setVoteError(error instanceof Error ? error.message : "投票失败，请稍后再试。");
      },
    });
  };

  const showLocalPreview = localFallback || (!view && !pollQuery.isLoading);
  const titleText = view?.question ?? definition.question;
  const allowMultiple = view?.allowMultiple ?? definition.allowMultiple;
  const isPending = pollQuery.isLoading && !view;
  const resultsMessage = resultsVisible
    ? view?.totalVoters
      ? `已有 ${view.totalVoters} 人参与`
      : "还没有人投票"
    : "投票后查看结果";

  return (
    <section
      className={cn("poll-embed", preview && "poll-embed--preview")}
      aria-labelledby={titleId}
    >
      <div className="poll-embed__top">
        <span className="poll-embed__kicker">
          <span className="poll-embed__signal" aria-hidden />
          POLL // OPEN
        </span>
        <span className="poll-embed__meta">{resultsMessage}</span>
      </div>
      <h3 id={titleId} className="poll-embed__question">
        {titleText}
      </h3>
      <p className="poll-embed__hint">
        {preview
          ? "编辑器预览 · 发布后读者可以登录投票"
          : showLocalPreview
            ? "保存文章后生成投票"
            : allowMultiple
              ? "可多选 · 登录后投票，允许修改"
              : "单选 · 登录后投票，允许修改"}
      </p>

      {isPending ? (
        <div className="poll-embed__loading" aria-busy="true">
          <Skeleton variant="rect" height={44} />
          <Skeleton variant="rect" height={44} />
        </div>
      ) : loadFailed ? (
        <p className="poll-embed__error" role="alert">
          投票加载失败，请稍后再试。
        </p>
      ) : (
        <>
          <div
            className={cn("poll-embed__options", resultsVisible && "poll-embed__options--results")}
            role={allowMultiple ? "group" : "radiogroup"}
            aria-labelledby={titleId}
          >
            {optionList.map((option) => {
              const optionView = view?.options.find((item) => item.key === option.key);
              const checked = selected.includes(option.key);
              const votes = optionView?.votes;
              const percent = optionView?.percent;
              return (
                <div className="poll-embed__option-wrap" key={option.key}>
                  <label
                    className={cn(
                      "poll-embed__option",
                      checked && "is-selected",
                      disableInputs && "is-disabled",
                      resultsVisible && "has-results",
                    )}
                  >
                    <input
                      type={allowMultiple ? "checkbox" : "radio"}
                      name={`poll-${definition.key}`}
                      value={option.key}
                      checked={checked}
                      disabled={disableInputs}
                      onChange={() => toggleOption(option.key)}
                    />
                    <span className="poll-embed__option-mark" aria-hidden />
                    <span className="poll-embed__option-label">{option.label}</span>
                    {resultsVisible && votes != null ? (
                      <span className="poll-embed__option-count">
                        {votes} 票 · {percent ?? 0}%
                      </span>
                    ) : null}
                    {resultsVisible && percent != null ? (
                      <span
                        className="poll-embed__bar"
                        aria-hidden
                        style={{ width: `${Math.min(100, percent)}%` }}
                      />
                    ) : null}
                  </label>
                </div>
              );
            })}
          </div>

          {voteError ? (
            <p className="poll-embed__error" role="alert">
              {voteError}
            </p>
          ) : null}

          {!me && !preview ? (
            <div className="poll-embed__gate">
              <CinematicLink
                to={`/login?returnTo=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
                className="cta cta--small cta--primary"
              >
                登录后投票 <DeyloomIcons.ArrowRightIcon />
              </CinematicLink>
              <span>投票需要登录，投完即可看到结果。</span>
            </div>
          ) : (
            <div className="poll-embed__actions">
              <Button
                size="sm"
                variant="solid"
                onClick={submit}
                loading={vote.isPending}
                disabled={!canVote || selected.length === 0 || preview}
              >
                {hasVoted ? "更新投票" : "投一票"}
              </Button>
              {!preview && !view?.canVote ? (
                <span className="poll-embed__status">文章发布后才能投票</span>
              ) : null}
              {preview ? <span className="poll-embed__status">预览模式不可投票</span> : null}
            </div>
          )}
        </>
      )}
    </section>
  );
}
