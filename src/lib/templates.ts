/** 结构模板：建书时生成 3—8 章的骨架，每章带一句「本章要证明什么」 */
export type TemplateId = "problem-solution" | "timeline" | "tutorial" | "blank";

export type TemplateChapter = { title: string; intent: string };

export const TEMPLATES: Array<{
  id: TemplateId;
  name: string;
  desc: string;
  chapters: TemplateChapter[];
}> = [
  {
    id: "problem-solution",
    name: "问题—方案型",
    desc: "适合方法论、专业经验类非虚构：先说清痛点，再给可执行解法。",
    chapters: [
      { title: "第一章　问题的表象", intent: "让读者在第一章就认出自己。" },
      { title: "第二章　代价与常见的误判", intent: "说明为什么现有的做法解决不了。" },
      { title: "第三章　真正的成因", intent: "把问题归因到一个可以被处理的结构上。" },
      { title: "第四章　方法总览", intent: "用一页纸讲清整套方法由哪几块组成。" },
      { title: "第五章　落地路径", intent: "给出从今天开始的第一、二、三步。" },
      { title: "第六章　常见的失败模式", intent: "提前说明会在哪里翻车，怎么回来。" },
    ],
  },
  {
    id: "timeline",
    name: "时间线型",
    desc: "适合复盘、行业史、个人经历类：按时间推进，每章一个阶段。",
    chapters: [
      { title: "第一章　起点", intent: "交代最初的处境与约束条件。" },
      { title: "第二章　第一个转折", intent: "指出决定走向的那个关键选择。" },
      { title: "第三章　扩张", intent: "描述规模变大后暴露的新问题。" },
      { title: "第四章　危机", intent: "把最糟的时刻写透，不美化。" },
      { title: "第五章　重构", intent: "说明如何从危机里重建秩序。" },
      { title: "第六章　当下与判断", intent: "给读者一个可迁移的结论。" },
    ],
  },
  {
    id: "tutorial",
    name: "教程型",
    desc: "适合工具书、SOP、课程讲义：每章一个可验收的产出。",
    chapters: [
      { title: "第一章　你将做出什么", intent: "先给成品，再讲过程。" },
      { title: "第二章　前置准备", intent: "列清环境、材料与最低要求。" },
      { title: "第三章　第一步：搭骨架", intent: "产出可以被检查的第一个版本。" },
      { title: "第四章　第二步：填内容", intent: "把骨架填到能用的程度。" },
      { title: "第五章　第三步：收口", intent: "处理一致性与边界情况。" },
      { title: "第六章　验收与下一步", intent: "给出自检清单与延伸方向。" },
    ],
  },
  {
    id: "blank",
    name: "空白",
    desc: "已经有了成熟目录的人，直接从零开始。",
    chapters: [],
  },
];

export function templateById(id?: string | null) {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[3];
}
