"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Database,
  KeyRound,
  LogOut,
  Orbit,
  Radio,
  Shield,
  Upload,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  API_BASE,
  createCsvJob,
  createSceneJob,
  fetchFiles,
  fetchJobs,
  fetchMe,
  loginRequest,
  logoutRequest,
  refreshRequest,
  registerRequest,
  uploadFile,
} from "@/lib/api";
import {
  authSchema,
  csvJobSchema,
  sceneJobSchema,
  type AuthFormValues,
  type CsvJobValues,
  type SceneJobValues,
} from "@/lib/schemas";
import { SceneCanvas } from "@/components/scene-canvas";
import type { Job, StoredFile, User, VisualizationPayload } from "@/lib/types";
import { useAppStore } from "@/stores/app-store";

export function DashboardClient() {
  const queryClient = useQueryClient();
  const {
    tokens,
    setTokens,
    statusText,
    setStatusText,
    socketState,
    setSocketState,
    events,
    pushEvent,
    clearSession,
  } = useAppStore();
  const [authForm, setAuthForm] = useState<AuthFormValues>({
    username: "admin",
    password: "admin123",
  });
  const [sceneForm, setSceneForm] = useState<SceneJobValues>({
    title: "仓储热力分布",
    dataset: "12,28,18,34,22,30,26,40",
    accent: "#c46c2f",
    sceneMode: "bars",
  });
  const [csvForm, setCsvForm] = useState<CsvJobValues>({
    title: "CSV 数据可视化任务",
    valueColumn: "value",
  });
  const [csvPreviewHeaders, setCsvPreviewHeaders] = useState<string[]>([]);
  const [csvPreviewRows, setCsvPreviewRows] = useState<string[][]>([]);
  const [csvPendingFile, setCsvPendingFile] = useState<File | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const raw = window.localStorage.getItem("ruiguang-auth");
    if (raw) {
      setTokens(JSON.parse(raw));
    }
  }, [setTokens]);

  useEffect(() => {
    if (!tokens) {
      window.localStorage.removeItem("ruiguang-auth");
      return;
    }
    window.localStorage.setItem("ruiguang-auth", JSON.stringify(tokens));
  }, [tokens]);

  const meQuery = useQuery<User>({
    queryKey: ["me", tokens?.access_token],
    queryFn: async () => fetchMe(tokens!.access_token),
    enabled: Boolean(tokens?.access_token),
  });

  const filesQuery = useQuery<StoredFile[]>({
    queryKey: ["files", tokens?.access_token],
    queryFn: async () => fetchFiles(tokens!.access_token),
    enabled: Boolean(tokens?.access_token),
  });

  const jobsQuery = useQuery<Job[]>({
    queryKey: ["jobs", tokens?.access_token],
    queryFn: async () => fetchJobs(tokens!.access_token),
    enabled: Boolean(tokens?.access_token),
    refetchInterval: 12000,
  });

  useEffect(() => {
    if (!tokens?.access_token) {
      socketRef.current?.close();
      return;
    }

    const wsBase = API_BASE.replace(/^http/, "ws");
    const socket = new WebSocket(`${wsBase}/ws/jobs?token=${tokens.access_token}`);
    socketRef.current = socket;

    socket.addEventListener("open", () => setSocketState("connected"));
    socket.addEventListener("close", () => setSocketState("disconnected"));
    socket.addEventListener("message", (message) => {
      const payload = JSON.parse(message.data);
      pushEvent(payload);
      queryClient.invalidateQueries({ queryKey: ["jobs", tokens.access_token] });
    });

    return () => socket.close();
  }, [pushEvent, queryClient, setSocketState, tokens]);

  const authMutation = useMutation({
    mutationFn: async (mode: "login" | "register") => {
      const parsed = authSchema.parse(authForm);
      return mode === "login" ? loginRequest(parsed) : registerRequest(parsed);
    },
    onSuccess: (nextTokens) => {
      setTokens(nextTokens);
      setStatusText("登录成功");
    },
    onError: (error) => {
      setStatusText(error instanceof Error ? error.message : "认证失败");
    },
  });

  const sceneJobMutation = useMutation({
    mutationFn: async () => {
      const parsed = sceneJobSchema.parse(sceneForm);
      return createSceneJob(tokens!.access_token, parsed);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["jobs", tokens?.access_token] });
      setStatusText("三维处理任务已提交");
    },
    onError: (error) => {
      setStatusText(error instanceof Error ? error.message : "任务提交失败");
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => uploadFile(tokens!.access_token, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["files", tokens?.access_token] });
      setStatusText("文件上传成功");
    },
    onError: (error) => {
      setStatusText(error instanceof Error ? error.message : "文件上传失败");
    },
  });

  const csvJobMutation = useMutation({
    mutationFn: async (file: File) => {
      const parsed = csvJobSchema.parse(csvForm);
      return createCsvJob(tokens!.access_token, {
        title: parsed.title,
        accent: sceneForm.accent,
        sceneMode: sceneForm.sceneMode,
        valueColumn: parsed.valueColumn ?? "",
        file,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["jobs", tokens?.access_token] });
      setStatusText("CSV 任务已提交");
      setCsvPendingFile(null);
    },
    onError: (error) => {
      setStatusText(error instanceof Error ? error.message : "CSV 任务提交失败");
    },
  });

  async function refreshSession() {
    if (!tokens?.refresh_token) {
      return;
    }

    try {
      const refreshed = await refreshRequest(tokens.refresh_token);
      setTokens(refreshed);
      setStatusText("令牌刷新成功");
    } catch {
      clearSession();
    }
  }

  async function handleLogout() {
    if (tokens?.refresh_token) {
      try {
        await logoutRequest(tokens.refresh_token);
      } catch {
        // Ignore API logout cleanup errors.
      }
    }

    clearSession();
    queryClient.clear();
  }

  function previewCsvFile(file: File | null) {
    if (!file) {
      setCsvPendingFile(null);
      setCsvPreviewHeaders([]);
      setCsvPreviewRows([]);
      return;
    }

    setCsvPendingFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const lines = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length === 0) {
        setCsvPreviewHeaders([]);
        setCsvPreviewRows([]);
        return;
      }

      const rows = lines.map((line) => line.split(",").map((cell) => cell.trim()));
      setCsvPreviewHeaders(rows[0] ?? []);
      setCsvPreviewRows(rows.slice(1, 6));

      const inferredHeader = rows[0]?.find((item) =>
        ["value", "amount", "count", "score"].includes(item.toLowerCase()),
      );
      if (inferredHeader) {
        setCsvForm((current) => ({ ...current, valueColumn: inferredHeader }));
      }
    };
    reader.readAsText(file, "utf-8");
  }

  const jobs = jobsQuery.data ?? [];
  const files = filesQuery.data ?? [];
  const featuredJob = jobs[0];
  const visualization = parseVisualizationPayload(featuredJob?.result_payload);
  const currentSceneMode = visualization?.scene_mode ?? sceneForm.sceneMode;

  const summary = useMemo(
    () => [
      { label: "角色", value: meQuery.data?.role ?? "guest", icon: Shield },
      { label: "文件", value: String(files.length), icon: Database },
      { label: "任务", value: String(jobs.length), icon: Activity },
      { label: "推送", value: socketState, icon: Radio },
    ],
    [files.length, jobs.length, meQuery.data?.role, socketState],
  );

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-6 py-6 md:px-10">
      <section className="rounded-[2rem] border border-line bg-panel-strong p-6 shadow-[0_24px_80px_rgba(77,54,31,0.12)] backdrop-blur md:p-8">
        <div className="grid gap-8 xl:grid-cols-[1.05fr_0.95fr]">
          <div className="flex flex-col gap-6 lg:justify-between">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-line bg-white/60 px-4 py-2 text-sm text-muted">
              <KeyRound className="h-4 w-4 text-accent" />
              中文 3D 数据可视化业务平台
            </div>
            <div>
              <h1 className="text-4xl font-semibold tracking-[-0.04em] md:text-6xl">
                数据上传、异步计算与 Three.js 三维呈现一体化。
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-8 text-muted md:text-lg">
                这个项目围绕岗位要求设计：FastAPI 后端、REST API、JWT 鉴权、刷新令牌、
                PostgreSQL 数据建模、Redis 后台任务、对象存储式文件管理，以及
                TypeScript + React + Next.js + Tailwind CSS + Three.js 的中文前端控制台。
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <InfoCard label="接口地址" value={API_BASE} />
              <InfoCard label="当前状态" value={statusText} />
            </div>
          </div>

          <div className="overflow-hidden rounded-[1.8rem] border border-line bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.7),rgba(239,225,208,0.92))] p-4 shadow-inner">
            <div className="mb-4 flex items-center justify-between rounded-2xl border border-line bg-white/55 px-4 py-3 text-sm text-muted">
              <span className="inline-flex items-center gap-2">
                <Orbit className="h-4 w-4 text-accent" />
                三维运行视图
              </span>
              <span className="rounded-full bg-foreground px-3 py-1 text-xs text-background">
                {featuredJob?.status ?? "idle"}
              </span>
            </div>
            <div className="h-[22rem] overflow-hidden rounded-[1.5rem] border border-line bg-[#efe1d0] md:h-[28rem]">
              <SceneCanvas
                title={featuredJob?.title ?? "等待计算任务"}
                status={featuredJob?.status ?? "idle"}
                progress={featuredJob?.progress ?? 0}
                accent={visualization?.accent ?? sceneForm.accent}
                sceneMode={currentSceneMode}
                bars={visualization?.bars ?? []}
                scatter={visualization?.scatter ?? []}
                wave={visualization?.wave ?? []}
              />
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <MetricCard label="数据点" value={String(visualization?.summary?.count ?? 0)} />
              <MetricCard label="最大值" value={String(visualization?.summary?.max ?? 0)} />
              <MetricCard label="平均值" value={String(visualization?.summary?.avg ?? 0)} />
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {summary.map((item) => (
          <article key={item.label} className="rounded-[1.5rem] border border-line bg-white/60 p-5">
            <item.icon className="h-5 w-5 text-accent" />
            <p className="mt-4 text-sm uppercase tracking-[0.2em] text-muted">{item.label}</p>
            <p className="mt-2 text-2xl font-semibold capitalize">{item.value}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Panel
          title="账号与鉴权"
          action={
            meQuery.data ? (
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm"
              >
                <LogOut className="h-4 w-4" />
                退出
              </button>
            ) : null
          }
        >
          <div className="grid gap-3">
            <input
              value={authForm.username}
              onChange={(event) =>
                setAuthForm((current) => ({ ...current, username: event.target.value }))
              }
              placeholder="用户名"
              className="rounded-2xl border border-line bg-white px-4 py-3 outline-none"
            />
            <input
              type="password"
              value={authForm.password}
              onChange={(event) =>
                setAuthForm((current) => ({ ...current, password: event.target.value }))
              }
              placeholder="密码"
              className="rounded-2xl border border-line bg-white px-4 py-3 outline-none"
            />
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => authMutation.mutate("login")}
                disabled={authMutation.isPending}
                className="rounded-full bg-accent px-5 py-3 text-sm font-medium text-white"
              >
                登录
              </button>
              <button
                onClick={() => authMutation.mutate("register")}
                disabled={authMutation.isPending}
                className="rounded-full border border-line bg-white px-5 py-3 text-sm font-medium"
              >
                注册
              </button>
              <button
                onClick={refreshSession}
                disabled={!tokens?.refresh_token}
                className="rounded-full border border-line bg-white px-5 py-3 text-sm font-medium"
              >
                刷新令牌
              </button>
            </div>
            <div className="rounded-2xl border border-dashed border-line bg-white/50 p-4 text-sm text-muted">
              {meQuery.data
                ? `当前用户：${meQuery.data.username}，角色：${meQuery.data.role}`
                : "未登录时无法提交文件和三维处理任务。"}
            </div>
          </div>
        </Panel>

        <Panel
          title="异步任务推送"
          action={<span className="text-sm text-muted">WebSocket: {socketState}</span>}
        >
          <div className="grid gap-3">
            {events.length === 0 ? (
              <EmptyState label="暂无实时任务事件" />
            ) : (
              events.map((event) => (
                <article
                  key={`${event.job_id}-${event.updated_at}`}
                  className="rounded-2xl border border-line bg-white/70 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium">任务 #{event.job_id}</p>
                    <span className="rounded-full bg-accent/10 px-3 py-1 text-xs text-accent">
                      {event.progress}%
                    </span>
                  </div>
                  <p className="mt-2 text-sm capitalize text-foreground">{event.status}</p>
                  <p className="mt-1 text-sm text-muted">{event.detail}</p>
                </article>
              ))
            )}
          </div>
        </Panel>
      </section>

      <section className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <Panel title="文件上传与 CSV 字段映射" action={<Upload className="h-4 w-4 text-accent" />}>
          <div className="grid gap-4">
            <label className="rounded-[1.5rem] border border-dashed border-line bg-white/60 p-5 text-sm text-muted">
              <span>上传任意文件到后端对象存储层。</span>
              <input
                type="file"
                className="mt-4 block w-full text-sm"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    uploadMutation.mutate(file);
                  }
                }}
              />
            </label>

            <div className="rounded-[1.5rem] border border-line bg-white/60 p-5">
              <p className="text-sm text-muted">
                上传 CSV 并选择数值字段。示例表头：`name,value,score`，通常把 `value`
                作为三维图形的主数值列。
              </p>
              <input
                value={csvForm.title}
                onChange={(event) =>
                  setCsvForm((current) => ({ ...current, title: event.target.value }))
                }
                className="mt-4 w-full rounded-2xl border border-line bg-white px-4 py-3 outline-none"
                placeholder="CSV 可视化任务名称"
              />
              {csvPreviewHeaders.length > 0 ? (
                <select
                  value={csvForm.valueColumn ?? ""}
                  onChange={(event) =>
                    setCsvForm((current) => ({ ...current, valueColumn: event.target.value }))
                  }
                  className="mt-4 w-full rounded-2xl border border-line bg-white px-4 py-3 outline-none"
                >
                  {csvPreviewHeaders.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={csvForm.valueColumn ?? ""}
                  onChange={(event) =>
                    setCsvForm((current) => ({ ...current, valueColumn: event.target.value }))
                  }
                  className="mt-4 w-full rounded-2xl border border-line bg-white px-4 py-3 outline-none"
                  placeholder="数值列字段名，例如 value"
                />
              )}
              <input
                type="file"
                accept=".csv,text/csv"
                className="mt-4 block w-full text-sm"
                onChange={(event) => previewCsvFile(event.target.files?.[0] ?? null)}
              />
              <button
                onClick={() => csvPendingFile && csvJobMutation.mutate(csvPendingFile)}
                disabled={!tokens?.access_token || !csvPendingFile || csvJobMutation.isPending}
                className="mt-4 w-fit rounded-full bg-accent px-5 py-3 text-sm font-medium text-white disabled:opacity-50"
              >
                提交 CSV 三维任务
              </button>
              {csvPreviewHeaders.length > 0 ? (
                <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-white">
                  <div className="border-b border-line px-4 py-3 text-sm font-medium text-foreground">
                    CSV 预览
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                      <thead className="bg-[#f5ede2] text-muted">
                        <tr>
                          {csvPreviewHeaders.map((header) => (
                            <th key={header} className="px-4 py-3 font-medium">
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreviewRows.map((row, rowIndex) => (
                          <tr key={rowIndex} className="border-t border-line">
                            {csvPreviewHeaders.map((_, cellIndex) => (
                              <td key={cellIndex} className="px-4 py-3 text-muted">
                                {row[cellIndex] ?? "-"}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="grid gap-3">
              {files.length === 0 ? (
                <EmptyState label="暂无已上传文件" />
              ) : (
                files.map((file) => (
                  <article key={file.id} className="rounded-2xl border border-line bg-white/70 p-4">
                    <p className="font-medium">{file.original_name}</p>
                    <p className="mt-1 text-sm text-muted">
                      {file.storage_backend} / {file.object_key}
                    </p>
                    <p className="mt-1 text-sm text-muted">{formatBytes(file.size)}</p>
                  </article>
                ))
              )}
            </div>
          </div>
        </Panel>

        <Panel title="三维处理任务配置" action={<Activity className="h-4 w-4 text-accent" />}>
          <div className="grid gap-4">
            <div className="grid gap-3">
              <input
                value={sceneForm.title}
                onChange={(event) =>
                  setSceneForm((current) => ({ ...current, title: event.target.value }))
                }
                className="rounded-2xl border border-line bg-white px-4 py-3 outline-none"
                placeholder="可视化标题"
              />
              <textarea
                value={sceneForm.dataset}
                onChange={(event) =>
                  setSceneForm((current) => ({ ...current, dataset: event.target.value }))
                }
                className="min-h-28 rounded-2xl border border-line bg-white px-4 py-3 outline-none"
                placeholder="输入数值数据，例如 12,28,18,34"
              />
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  value={sceneForm.accent}
                  onChange={(event) =>
                    setSceneForm((current) => ({ ...current, accent: event.target.value }))
                  }
                  className="rounded-2xl border border-line bg-white px-4 py-3 outline-none"
                  placeholder="#c46c2f"
                />
                <select
                  value={sceneForm.sceneMode}
                  onChange={(event) =>
                    setSceneForm((current) => ({
                      ...current,
                      sceneMode: event.target.value as "bars" | "scatter" | "wave",
                    }))
                  }
                  className="rounded-2xl border border-line bg-white px-4 py-3 outline-none"
                >
                  <option value="bars">柱状模式</option>
                  <option value="scatter">散点模式</option>
                  <option value="wave">波形模式</option>
                </select>
              </div>
              <button
                onClick={() => sceneJobMutation.mutate()}
                disabled={!tokens?.access_token || sceneJobMutation.isPending}
                className="w-fit rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background disabled:opacity-50"
              >
                提交三维处理任务
              </button>
            </div>

            <div className="rounded-[1.5rem] border border-dashed border-line bg-white/50 p-5 text-sm text-muted">
              前端采用 `TanStack Query` 管理接口数据，`Zustand` 管理会话与实时状态，
              `Zod` 负责表单校验。Three.js 结果直接绑定后端任务输出，而不是静态展示。
            </div>

            <div className="grid gap-3">
              {jobs.length === 0 ? (
                <EmptyState label="暂无计算任务" />
              ) : (
                jobs.map((job) => {
                  const payload = parseVisualizationPayload(job.result_payload);
                  return (
                    <article key={job.id} className="rounded-2xl border border-line bg-white/70 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium">{job.title}</p>
                        <span className="rounded-full bg-foreground px-3 py-1 text-xs text-background">
                          {job.status}
                        </span>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/8">
                        <div
                          className="h-full rounded-full bg-accent transition-[width]"
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                      <p className="mt-2 text-sm text-muted">{job.detail}</p>
                      <p className="mt-2 text-xs text-muted">
                        模式：{payload?.scene_mode ?? "bars"}
                      </p>
                      {payload?.dataset ? (
                        <p className="mt-1 text-xs text-muted">数据：{payload.dataset.join(", ")}</p>
                      ) : null}
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </Panel>
      </section>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.5rem] border border-line bg-white/70 px-5 py-4 text-sm text-muted">
      <p>{label}</p>
      <p className="mt-1 break-all font-medium text-foreground">{value}</p>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.25rem] border border-line bg-white/60 p-4">
      <p className="text-xs uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="mt-2 text-lg font-semibold">{value}</p>
    </div>
  );
}

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[2rem] border border-line bg-panel-strong p-6 backdrop-blur">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="rounded-[1.5rem] border border-dashed border-line bg-white/50 p-5 text-sm text-muted">
      {label}
    </div>
  );
}

function formatBytes(value: number) {
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function parseVisualizationPayload(payload: string | undefined): VisualizationPayload | null {
  if (!payload) {
    return null;
  }

  try {
    return JSON.parse(payload) as VisualizationPayload;
  } catch {
    return null;
  }
}
