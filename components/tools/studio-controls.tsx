import { boundaries, presets, type Mode, type Settings } from '@/lib/image-studio';

const input = 'mt-1.5 block h-9 w-full min-w-0 rounded-lg border bg-background px-2 font-normal';
const hint = 'text-xs font-normal leading-5 text-muted-foreground';

function Choices({
  title,
  values,
  value,
  onChange,
}: {
  title: string;
  values: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={title}>
      <p className="mb-2">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <button
            type="button"
            key={v}
            aria-pressed={v === value}
            onClick={() => onChange(v)}
            className="flex-1 whitespace-nowrap rounded-lg border px-2 py-2 text-xs hover:border-indigo-400 aria-pressed:border-indigo-500 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700 dark:aria-pressed:bg-indigo-950 dark:aria-pressed:text-indigo-200"
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  change,
  suffix = '',
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  change: (n: number) => void;
  suffix?: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-3 text-xs">
      <span>{label}</span>
      <input
        aria-label={label}
        className="h-5 min-w-0 flex-1 accent-indigo-600 disabled:opacity-40"
        disabled={disabled}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
      <span className="w-10 text-right tabular-nums text-muted-foreground">
        {Math.round(value)}
        {suffix}
      </span>
    </label>
  );
}

export default function StudioControls({
  mode,
  s,
  set,
  axes,
  sourceSize,
}: {
  mode: Mode;
  s: Settings;
  set: (patch: Partial<Settings>) => void;
  axes: boolean[];
  sourceSize: number[];
}) {
  const photo = mode === 'id-photo';
  const crop = mode === 'image-crop';
  const dimensions = (first: 'rows' | 'width', second: 'cols' | 'height', names: string[]) => (
    <div className="grid grid-cols-2 gap-3">
      {[first, second].map((key, i) => (
        <label key={key}>
          {names[i]}
          <input
            className={input}
            type="number"
            min={1}
            max={first === 'rows' ? 10 : photo ? 2000 : 10000}
            value={s[key] || ''}
            onChange={(e) => set({ [key]: Number(e.target.value) })}
          />
        </label>
      ))}
    </div>
  );
  const color = (label: string) => (
    <label className="flex items-center justify-between">
      {label}
      <input
        type="color"
        value={s.color}
        onChange={(e) => set({ color: e.target.value })}
        className="h-8 w-16 cursor-pointer bg-transparent"
      />
    </label>
  );
  return (
    <>
      {photo && (
        <>
          <Choices
            title="照片规格"
            values={[...presets.map((p) => p[0]), '自定义']}
            value={s.preset}
            onChange={(preset) => {
              const size = presets.find((p) => p[0] === preset);
              set(size ? { preset, width: size[1], height: size[2] } : { preset });
            }}
          />
          <div>
            <p className="mb-2">背景颜色</p>
            <div className="flex flex-wrap gap-2">
              {[
                ['原图', ''],
                ['白底', '#ffffff'],
                ['蓝底', '#438edb'],
                ['红底', '#d82935'],
              ].map(([name, bg]) => (
                <button
                  key={name}
                  aria-pressed={s.bg === bg}
                  className="flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1 py-2 text-xs aria-pressed:border-indigo-500 aria-pressed:ring-1 aria-pressed:ring-indigo-400"
                  onClick={() => set({ bg })}
                >
                  {bg && <span className="h-3 w-3 rounded-full border" style={{ background: bg }} />}
                  {name}
                </button>
              ))}
              <input
                aria-label="自定义背景色"
                type="color"
                className="h-8 w-8 cursor-pointer bg-transparent"
                value={s.bg || '#f0f4fa'}
                onChange={(e) => set({ bg: e.target.value })}
              />
            </div>
          </div>
          {s.bg && (
            <>
              <Slider
                label="换底容差"
                min={5}
                max={140}
                value={s.tolerance}
                change={(tolerance) => set({ tolerance })}
              />
              <p className={hint}>
                从照片上方两角取色，适合纯色背景。请检查发丝和衣领，误染时降低容差或选原图。
              </p>
            </>
          )}
        </>
      )}
      {crop && (
        <Choices
          title="裁剪比例"
          values={['原图', '1:1', '4:3', '3:4', '16:9', '9:16', '自定义']}
          value={s.ratio}
          onChange={(ratio) => set({ ratio })}
        />
      )}
      {((photo && s.preset === '自定义') || (crop && s.ratio === '自定义')) &&
        dimensions('width', 'height', ['宽度 (px)', '高度 (px)'])}
      {(photo || crop) && (
        <div className="space-y-2.5">
          <Slider
            label="缩放"
            min={100}
            max={400}
            suffix="%"
            value={s.zoom}
            change={(zoom) => set({ zoom })}
          />
          <Slider
            label="水平"
            min={0}
            max={100}
            value={s.x}
            change={(x) => set({ x })}
            disabled={!axes[0]}
          />
          <Slider
            label="垂直"
            min={0}
            max={100}
            value={s.y}
            change={(y) => set({ y })}
            disabled={!axes[1]}
          />
        </div>
      )}
      {mode === 'image-stitch' && (
        <>
          <Choices
            title="拼接方向"
            values={['纵向长图', '横向长图']}
            value={s.vertical ? '纵向长图' : '横向长图'}
            onChange={(v) => set({ vertical: v === '纵向长图' })}
          />
          <Slider
            label="间距"
            min={0}
            max={100}
            suffix="px"
            value={s.gap}
            change={(gap) => set({ gap })}
          />
          {color('背景色')}
          <p className={hint}>
            以最小{s.vertical ? '宽度' : '高度'}为准等比缩放，用列表中的箭头调整顺序。
          </p>
        </>
      )}
      {mode === 'image-to-pdf' && (
        <>
          <Choices
            title="页面大小"
            values={['A4 纵向', 'A4 横向', '跟随原图']}
            value={s.paper}
            onChange={(paper) => set({ paper })}
          />
          {s.paper !== '跟随原图' && (
            <Slider
              label="页边距"
              min={0}
              max={100}
              suffix="pt"
              value={s.margin}
              change={(margin) => set({ margin })}
            />
          )}
          <p className={hint}>
            一张图一页，透明部分填白。选择跟随原图时，每个像素对应 1
            pt。拖动文件或用箭头排序，点击文件名可逐页预览。
          </p>
        </>
      )}
      {mode === 'image-watermark' && (
        <>
          <label className="block">
            水印文字
            <input
              className={input}
              value={s.text}
              maxLength={60}
              onChange={(e) => set({ text: e.target.value })}
            />
          </label>
          <Choices
            title="排列方式"
            values={['平铺', '居中', '右下角']}
            value={s.style}
            onChange={(style) => set({ style })}
          />
          {s.style === '平铺' && (
            <Slider
              label="重复间距"
              min={10}
              max={300}
              suffix="%"
              value={s.spacing}
              change={(spacing) => set({ spacing })}
            />
          )}
          {color('文字颜色')}
          <Slider
            label="字号占短边"
            min={2}
            max={20}
            suffix="%"
            value={s.size}
            change={(size) => set({ size })}
          />
          <Slider
            label="不透明度"
            min={5}
            max={100}
            suffix="%"
            value={s.opacity}
            change={(opacity) => set({ opacity })}
          />
          <Slider
            label="倾斜角度"
            min={-90}
            max={90}
            suffix="°"
            value={s.angle}
            change={(angle) => set({ angle })}
          />
        </>
      )}
      {mode === 'image-split' && (
        <>
          {dimensions('rows', 'cols', ['行数', '列数'])}
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer">微调分割线</summary>
            {(['cutsX', 'cutsY'] as const).map((key, axis) => {
              const count = axis ? s.rows : s.cols;
              const size = sourceSize[axis];
              if (!Number.isInteger(count) || count < 2 || count > 10 || count > size) return null;
              const lines = boundaries(count, size, s[key]);
              return lines.slice(1, -1).map((n, i) => (
                <div key={key + i} className="mt-3">
                  <Slider
                    label={(axis ? '横线 ' : '竖线 ') + (i + 1)}
                    min={lines[i] + 1}
                    max={lines[i + 2] - 1}
                    value={n}
                    suffix="px"
                    change={(value) => {
                      const next = lines.slice(1, -1);
                      next[i] = value;
                      set({ [key]: next });
                    }}
                  />
                </div>
              ));
            })}
            <button
              className="mt-3 text-xs text-indigo-500"
              onClick={() => set({ cutsX: [], cutsY: [] })}
            >
              恢复均分
            </button>
          </details>
          <div className="flex gap-2">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                className="flex-1 rounded-lg border p-2 text-xs hover:border-indigo-400"
                onClick={() => set({ rows: n, cols: n })}
              >
                {n * n} 宫格
              </button>
            ))}
          </div>
          <label className="block">
            文件名前缀
            <input
              className={input}
              maxLength={32}
              value={s.prefix}
              onChange={(e) => set({ prefix: e.target.value })}
            />
          </label>
          <p className={hint}>每行、每列最多 10 格。从左上角逐行编号，预览线不写入图片。</p>
        </>
      )}
      {mode !== 'image-to-pdf' && (
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <Choices
              title="导出格式"
              values={['JPG', 'PNG']}
              value={s.format.toUpperCase()}
              onChange={(v) => set({ format: v.toLowerCase() })}
            />
          </div>
          {photo && s.format === 'jpg' && (
            <label className="w-1/2">
              单张上限 (KB)
              <input
                className={input}
                type="number"
                min="1"
                max="10000"
                placeholder="可选，如 50"
                value={s.kb}
                onChange={(e) => set({ kb: e.target.value })}
              />
            </label>
          )}
        </div>
      )}
    </>
  );
}
