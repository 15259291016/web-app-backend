import { z } from "zod";

export const authSchema = z.object({
  username: z.string().min(3, "用户名至少 3 位"),
  password: z.string().min(6, "密码至少 6 位"),
});

export const sceneJobSchema = z.object({
  title: z.string().min(2, "场景名称至少 2 位"),
  dataset: z.string().min(3, "请输入数值数据"),
  accent: z.string().regex(/^#?[0-9a-fA-F]{6}$/, "请输入合法的十六进制颜色"),
  sceneMode: z.enum(["bars", "scatter", "wave"]),
});

export const csvJobSchema = z.object({
  title: z.string().min(2, "CSV 任务名称至少 2 位"),
  valueColumn: z.string().optional(),
});

export type AuthFormValues = z.infer<typeof authSchema>;
export type SceneJobValues = z.infer<typeof sceneJobSchema>;
export type CsvJobValues = z.infer<typeof csvJobSchema>;
