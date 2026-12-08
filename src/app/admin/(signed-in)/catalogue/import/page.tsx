/**
 * @purpose GET /admin/catalogue/import: template links, a florist's current list, the upload form, its refusals and recent uploads
 * @spec 012b
 *
 * Spec 012b §14.10, §5.3 (TASK-319), after `docs/design/wireframes/admin-catalogue-import-desktop`
 * and `-mobile` (upload page, empty, file refused, 403). `catalogue.edit` first. The form posts
 * to `POST /admin/api/catalogue/import`, which answers with a redirect: back here with
 * `?refused=<code>` (and a count or one of our column ids, never a cell value or the file's name),
 * or on to the check page. Server-rendered, no client island.
 */
import type { ReactElement } from "react";
import { z } from "zod";

import { launchLocales } from "@/config/locales";
import { SearchParamsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  adminT,
  catalogueBackupWarning,
  importFlorists,
  recentImports,
  requireAdminPage,
} from "@/modules/admin";
import { FileRefusalSchema } from "@/modules/catalog";
import { formatDate, formatLanguageName, formatNumber } from "@/modules/i18n";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminRefusal,
  adminButtonClass,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminChip,
  AdminEmpty,
  AdminRow,
  AdminTable,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";

import { AdminFrame } from "../../frame";

export const dynamic = "force-dynamic";

const TEMPLATE = "/admin/api/catalogue/import/template";
const UPLOAD = "/admin/api/catalogue/import";
const PRODUCTS = "/admin/catalogue/products";

const RefusedQuerySchema = z
  .object({
    refused: FileRefusalSchema.shape.code,
    count: z.coerce.number().int().nonnegative().optional(),
    column: z
      .string()
      .regex(/^[a-z_-]{1,40}$/u)
      .optional(),
  })
  .catch({ refused: "empty" })
  .optional();

const STATUS_TONE = {
  previewed: "warn",
  applied: "ok",
  expired: "plain",
} as const;

export default async function CatalogueImportPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("catalogue.edit");
  const params = SearchParamsSchema.parse(await searchParams);
  const refusal =
    params["refused"] === undefined
      ? undefined
      : RefusedQuerySchema.parse(params);
  const user = {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
  const [imports, florists] = await Promise.all([
    recentImports(user),
    importFlorists(user),
  ]);
  const zone = session.timeZone;
  const locales = session.roles.includes("admin")
    ? launchLocales.map((code) => formatLanguageName(code, "en")).join(", ")
    : null;
  const card =
    "bg-card grid gap-[12px] rounded-[12px] p-[18px] shadow-[inset_0_0_0_1px_var(--color-rule)]";
  const t = (
    key: Parameters<typeof adminT>[0],
    values?: Record<string, string | number>,
  ): string => adminT(key, values);

  return (
    <AdminFrame
      session={session}
      current="catalogue"
      backupWarning={await catalogueBackupWarning()}
    >
      <div className="grid gap-[20px]">
        <header>
          <a href={PRODUCTS} className="text-ink-2 text-[14px]">
            {t("admin.catalogue.back")}
          </a>
          <AdminPageTitle>{t("admin.catalogue.import.title")}</AdminPageTitle>
          <p className="text-ink-3 mt-[6px] text-[14px]">
            {t("admin.catalogue.import.lede")}
          </p>
        </header>
        {refusal === undefined ? null : (
          <div className="bg-blush grid gap-[4px] rounded-[10px] p-[14px] [border-inline-start:4px_solid_var(--color-danger)]">
            <AdminRefusal>
              {t("admin.catalogue.import.refused.title")}
            </AdminRefusal>
            <p className="text-[14px]">
              {t(`admin.catalogue.import.refused.${refusal.refused}`, {
                count: refusal.count ?? 0,
                column: refusal.column ?? "",
              })}
            </p>
          </div>
        )}
        <div className="grid gap-[20px] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="grid content-start gap-[20px]">
            <section className={card} aria-labelledby="import-template">
              <h2 id="import-template" className="text-[18px] font-bold">
                {t("admin.catalogue.import.template.title")}
              </h2>
              <p className="text-ink-2 text-[14px]">
                {t("admin.catalogue.import.template.body")}
              </p>
              <div className="flex flex-wrap gap-[10px]">
                <a
                  href={`${TEMPLATE}?format=xlsx`}
                  className={adminButtonClass("ink")}
                  download
                >
                  {t("admin.catalogue.import.template.xlsx")}
                </a>
                <a
                  href={`${TEMPLATE}?format=csv`}
                  className={adminButtonClass("ghost")}
                  download
                >
                  {t("admin.catalogue.import.template.csv")}
                </a>
              </div>
              {florists.length === 0 ? null : (
                <form
                  method="get"
                  action={TEMPLATE}
                  className="border-rule grid gap-[8px] border-t pt-[12px]"
                >
                  <input type="hidden" name="format" value="xlsx" />
                  <h3 className="text-[14px] font-bold">
                    {t("admin.catalogue.import.template.fromFlorist")}
                  </h3>
                  <div className="flex flex-wrap items-end gap-[10px]">
                    <label className="grid gap-[4px] text-[13px]">
                      <span className="text-ink-3 font-bold uppercase">
                        {t("admin.catalogue.import.template.florist")}
                      </span>
                      <select
                        name="florist"
                        className="border-field-edge bg-card min-h-[36px] rounded-[8px] border px-[10px]"
                      >
                        {florists.map((florist) => (
                          <option key={florist.code} value={florist.code}>
                            {florist.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="submit" className={adminButtonClass("ghost")}>
                      {t("admin.catalogue.import.template.download")}
                    </button>
                  </div>
                  <p className="text-ink-3 text-[13px]">
                    {t("admin.catalogue.import.template.downloadBody")}
                  </p>
                </form>
              )}
            </section>
            <section className={card} aria-labelledby="import-upload">
              <h2 id="import-upload" className="text-[18px] font-bold">
                {t("admin.catalogue.import.upload.title")}
              </h2>
              <form
                method="post"
                action={UPLOAD}
                encType="multipart/form-data"
                className="grid gap-[10px]"
              >
                <label
                  htmlFor="import-file"
                  className="text-ink-3 text-[13px] font-bold uppercase"
                >
                  {t("admin.catalogue.import.upload.label")}
                </label>
                <input
                  id="import-file"
                  type="file"
                  name="file"
                  required
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  aria-describedby="import-file-limits"
                  className="border-field-edge rounded-[10px] border border-dashed p-[18px] text-[14px]"
                />
                <p id="import-file-limits" className="text-ink-3 text-[13px]">
                  {t("admin.catalogue.import.upload.limits")}
                </p>
                <div>
                  <button type="submit" className={adminButtonClass("primary")}>
                    {t("admin.catalogue.import.upload.submit")}
                  </button>
                </div>
                <p className="text-ink-2 text-[13px]">
                  {t("admin.catalogue.import.upload.note")}
                </p>
              </form>
            </section>
          </div>
          <aside className={card} aria-labelledby="import-does">
            <h2 id="import-does" className="text-[16px] font-bold">
              {t("admin.catalogue.import.does.title")}
            </h2>
            <ul className="text-ink-2 grid list-disc gap-[6px] ps-[18px] text-[14px]">
              <li>{t("admin.catalogue.import.does.items.drafts")}</li>
              <li>{t("admin.catalogue.import.does.items.all")}</li>
              <li>{t("admin.catalogue.import.does.items.live")}</li>
              <li>{t("admin.catalogue.import.does.items.status")}</li>
              <li>{t("admin.catalogue.import.does.items.blank")}</li>
              <li>{t("admin.catalogue.import.does.items.country")}</li>
              <li>{t("admin.catalogue.import.does.items.seed")}</li>
              {locales === null ? null : (
                <li>
                  {t("admin.catalogue.import.does.items.locales", { locales })}
                </li>
              )}
              <li>{t("admin.catalogue.import.does.items.photos")}</li>
            </ul>
          </aside>
        </div>
        <section className="grid gap-[10px]" aria-labelledby="import-recent">
          <div>
            <h2 id="import-recent" className="text-[18px] font-bold">
              {t("admin.catalogue.import.recent.title")}
            </h2>
            <p className="text-ink-3 text-[13px]">
              {t("admin.catalogue.import.recent.kept")}
            </p>
          </div>
          {imports.length === 0 ? (
            <AdminEmpty title={t("admin.catalogue.import.recent.emptyTitle")}>
              <p>{t("admin.catalogue.import.recent.emptyBody")}</p>
            </AdminEmpty>
          ) : (
            <AdminTable
              caption={t("admin.catalogue.import.recent.caption")}
              columns={[
                {
                  key: "uploaded",
                  label: t("admin.catalogue.import.recent.uploaded", { zone }),
                },
                { key: "by", label: t("admin.catalogue.import.recent.by") },
                { key: "file", label: t("admin.catalogue.import.recent.file") },
                {
                  key: "rows",
                  label: t("admin.catalogue.import.recent.rows"),
                  align: "end",
                },
                {
                  key: "result",
                  label: t("admin.catalogue.import.recent.result"),
                },
                {
                  key: "status",
                  label: t("admin.catalogue.import.recent.status"),
                },
                {
                  key: "open",
                  label: t("admin.catalogue.import.recent.open"),
                  hidden: true,
                },
              ]}
            >
              {imports.map((item) => (
                <AdminRow key={item.id}>
                  <AdminCell nowrap>
                    {formatDate(item.createdAt, "en", "dayMonthYearTime", zone)}
                  </AdminCell>
                  <AdminCell>{item.createdBy}</AdminCell>
                  <AdminCell>
                    {t(`admin.catalogue.import.format.${item.format}`)}
                  </AdminCell>
                  <AdminCell align="end">
                    {formatNumber(item.counts.rows, "en")}
                  </AdminCell>
                  <AdminCell>
                    {t("admin.catalogue.import.result", { ...item.counts })}
                  </AdminCell>
                  <AdminCell>
                    <AdminChip tone={STATUS_TONE[item.status]}>
                      {t(`admin.catalogue.import.status.${item.status}`)}
                    </AdminChip>
                  </AdminCell>
                  <AdminCell>
                    <AdminTableLink href={`/admin/catalogue/import/${item.id}`}>
                      {t("admin.catalogue.import.recent.open")}
                    </AdminTableLink>
                  </AdminCell>
                </AdminRow>
              ))}
            </AdminTable>
          )}
        </section>
      </div>
    </AdminFrame>
  );
}
