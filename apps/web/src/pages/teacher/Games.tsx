import { OutcomeTags } from "../../components/OutcomeTags";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { Game } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select, Skeleton } from "../../components/ui";
import { Icon } from "../../components/icons";
import { GameFrame } from "../../components/GameFrame";
import { AssignForm } from "./AssignDialog";

export function TeacherGames() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [filter, setFilter] = useState({ board: "", grade: "", subject: "", search: "" });
  const games = useQuery({ queryKey: ["games", filter], queryFn: () => api.get<Game[]>(`/games${qs(filter)}`) });
  const [preview, setPreview] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const blank = { title: "", board: "CBSE", grade: "7", subject: "Science", chapter: "", embed: "" };
  const [form, setForm] = useState(blank);
  const add = useMutation({
    mutationFn: () => api.post("/games", { ...form, grade: Number(form.grade) }),
    onSuccess: () => {
      setForm(blank);
      setAdding(false);
      qc.invalidateQueries({ queryKey: ["games"] });
    },
  });

  return (
    <>
      <PageHeader
        title={t("nav.games")}
        subtitle={t("gameRepo.subtitle")}
        action={<Button variant={adding ? "secondary" : "primary"} onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? t("common.close") : t("gameRepo.add")}</Button>}
      />
      {adding && (
        <Card title={t("gameRepo.add")} className="mb-6">
          <form
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate();
            }}
          >
            <Field label={t("common.title")}>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </Field>
            <Field label={t("common.subject")}>
              <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
            </Field>
            <Field label={t("gameRepo.chapter")}>
              <Input value={form.chapter} onChange={(e) => setForm({ ...form, chapter: e.target.value })} required />
            </Field>
            <Field label={t("common.board")}>
              <Select value={form.board} onChange={(e) => setForm({ ...form, board: e.target.value })}>
                <option value="CBSE">CBSE</option>
                <option value="TN">{t("common.boardTN")}</option>
              </Select>
            </Field>
            <Field label={t("common.grade")}>
              <Select value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </Select>
            </Field>
            <Field label={t("gameRepo.embed")} hint={t("gameRepo.embedHint")}>
              <Input value={form.embed} onChange={(e) => setForm({ ...form, embed: e.target.value })} required />
            </Field>
            <div className="space-y-3 sm:col-span-2 lg:col-span-3">
              <ErrorText error={add.error} />
              <Button busy={add.isPending}>{t("gameRepo.save")}</Button>
            </div>
          </form>
        </Card>
      )}

      <form role="search" aria-label={t("gameRepo.filters")} className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.6fr)]" onSubmit={(e) => e.preventDefault()}>
        <Field label={t("common.board")}>
          <Select value={filter.board} onChange={(e) => setFilter({ ...filter, board: e.target.value })}>
            <option value="">{t("gameRepo.allBoards")}</option>
            <option value="CBSE">CBSE</option>
            <option value="TN">{t("common.boardTN")}</option>
          </Select>
        </Field>
        <Field label={t("common.grade")}>
          <Select value={filter.grade} onChange={(e) => setFilter({ ...filter, grade: e.target.value })}>
            <option value="">{t("gameRepo.allGrades")}</option>
            {[6, 7, 8, 9, 10].map((g) => (
              <option key={g} value={g}>
                {t("common.classN", { n: g })}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("common.subject")}>
          <Select value={filter.subject} onChange={(e) => setFilter({ ...filter, subject: e.target.value })}>
            <option value="">{t("gameRepo.allSubjects")}</option>
            <option value="Science">{t("gameRepo.science")}</option>
            <option value="Mathematics">{t("gameRepo.maths")}</option>
          </Select>
        </Field>
        <Field label={t("gameRepo.searchLabel")}>
          <Input type="search" placeholder={t("gameRepo.search")} value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
        </Field>
      </form>

      {games.isLoading ? (
        <div>
          <span role="status" className="sr-only">{t("common.loading")}</span>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : games.isError ? (
        <div className="space-y-3">
          <ErrorText error={t("gameRepo.error")} />
          <Button variant="secondary" onClick={() => games.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : !games.data?.length ? (
        <Empty>{t("gameRepo.empty")}</Empty>
      ) : (
        <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
          {games.data.map((g) => (
            <li key={g.id} className="px-4 py-4 sm:px-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-6">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-pretty">{g.title}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                    <span>{g.board === "TN" ? t("common.boardTN") : "CBSE"}</span>
                    <span>{t("common.classN", { n: g.grade })}</span>
                    <span>{g.subject}</span>
                    {g.schoolId === null && <Badge tone="green">ChemAmaze</Badge>}
                    {g.crossBoard && <Badge tone="amber">{t("gameRepo.crossBoard")}</Badge>}
                  </p>
                  <OutcomeTags tags={g.outcomes} />
                </div>
                <div className="flex flex-wrap gap-2 md:shrink-0">
                  <Button variant="ghost" onClick={() => setPreview(preview === g.id ? null : g.id)} aria-expanded={preview === g.id}>
                    <Icon name="eye" size={18} />
                    {preview === g.id ? t("common.close") : t("gameRepo.preview")}
                  </Button>
                  <Button variant="secondary" onClick={() => setAssigning(assigning === g.id ? null : g.id)} aria-expanded={assigning === g.id}>
                    {t("assign.assign")}
                  </Button>
                </div>
              </div>
              {preview === g.id && (
                <div className="mt-4 max-w-2xl">
                  <GameFrame game={g} />
                </div>
              )}
              {assigning === g.id && <AssignForm type="GAME" refId={g.id} defaultTitle={g.title} onDone={() => setAssigning(null)} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
