import { OutcomeTags } from "../../components/OutcomeTags";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { Game } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Loading, PageHeader, Select } from "../../components/ui";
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
        action={<Button onClick={() => setAdding(!adding)}>{adding ? t("common.close") : t("gameRepo.add")}</Button>}
      />
      {adding && (
        <Card title={t("gameRepo.add")} className="mb-6">
          <form
            className="grid gap-3 md:grid-cols-3"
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
            <div className="md:col-span-3 space-y-2">
              <ErrorText error={add.error} />
              <Button disabled={add.isPending}>{t("gameRepo.save")}</Button>
            </div>
          </form>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <Select className="max-w-36" value={filter.board} onChange={(e) => setFilter({ ...filter, board: e.target.value })}>
          <option value="">{t("gameRepo.allBoards")}</option>
          <option value="CBSE">CBSE</option>
          <option value="TN">{t("common.boardTN")}</option>
        </Select>
        <Select className="max-w-32" value={filter.grade} onChange={(e) => setFilter({ ...filter, grade: e.target.value })}>
          <option value="">{t("gameRepo.allGrades")}</option>
          {[6, 7, 8, 9, 10].map((g) => (
            <option key={g} value={g}>
              {t("common.classN", { n: g })}
            </option>
          ))}
        </Select>
        <Select className="max-w-40" value={filter.subject} onChange={(e) => setFilter({ ...filter, subject: e.target.value })}>
          <option value="">{t("gameRepo.allSubjects")}</option>
          <option value="Science">{t("gameRepo.science")}</option>
          <option value="Mathematics">{t("gameRepo.maths")}</option>
        </Select>
        <Input className="max-w-64" placeholder={t("gameRepo.search")} value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
      </div>

      {games.isLoading ? (
        <Loading />
      ) : !games.data?.length ? (
        <Empty>{t("gameRepo.empty")}</Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {games.data.map((g) => (
            <Card key={g.id}>
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <div className="font-medium">{g.title}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge tone="indigo">{g.board === "TN" ? t("common.boardTN") : "CBSE"}</Badge>
                    <Badge>{t("common.classN", { n: g.grade })}</Badge>
                    <Badge>{g.subject}</Badge>
                    {g.schoolId === null && <Badge tone="green">ChemAmaze</Badge>}
                    {g.crossBoard && <Badge tone="amber">{t("gameRepo.crossBoard")}</Badge>}
                  </div>
                  <OutcomeTags tags={g.outcomes} />
                </div>
                <Button variant="secondary" onClick={() => setPreview(preview === g.id ? null : g.id)}>
                  {preview === g.id ? t("common.close") : t("gameRepo.preview")}
                </Button>
                <Button onClick={() => setAssigning(assigning === g.id ? null : g.id)}>{t("assign.assign")}</Button>
              </div>
              {preview === g.id && (
                <div className="mt-3">
                  <GameFrame game={g} />
                </div>
              )}
              {assigning === g.id && <AssignForm type="GAME" refId={g.id} defaultTitle={g.title} onDone={() => setAssigning(null)} />}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
