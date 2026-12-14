import * as echarts from 'echarts';
import type { TelemetrySnapshot } from '../engine/types.ts';

export class TelemetryChartsSuite {
  private tpsChart: echarts.ECharts | null = null;
  private heatmapChart: echarts.ECharts | null = null;
  private gaugeChart: echarts.ECharts | null = null;
  private gpuCpuChart: echarts.ECharts | null = null;

  mount(
    tpsEl: HTMLElement,
    heatmapEl: HTMLElement,
    gaugeEl: HTMLElement,
    gpuCpuEl?: HTMLElement | null,
  ): void {
    this.dispose();
    this.tpsChart = echarts.init(tpsEl);
    this.heatmapChart = echarts.init(heatmapEl);
    this.gaugeChart = echarts.init(gaugeEl);
    if (gpuCpuEl) {
      this.gpuCpuChart = echarts.init(gpuCpuEl);
    }
  }

  update(history: TelemetrySnapshot[], latest: TelemetrySnapshot): void {
    const labels = history.map((h) =>
      new Date(h.timestamp).toLocaleTimeString('en-IN', {
        hour12: false,
        minute: '2-digit',
        second: '2-digit',
      }),
    );

    if (this.gpuCpuChart) {
      this.gpuCpuChart.setOption({
        backgroundColor: 'transparent',
        animationDuration: 220,
        tooltip: {
          trigger: 'axis',
          backgroundColor: '#0D121C',
          borderColor: 'rgba(0,240,255,0.4)',
          textStyle: { color: '#E6EDF7', fontFamily: 'JetBrains Mono', fontSize: 11 },
        },
        legend: {
          data: ['GPU %', 'CPU %', 'Memory %', 'Payment TPS'],
          textStyle: { color: '#CBD5E1', fontSize: 11, fontFamily: 'JetBrains Mono' },
          top: 2,
          left: 'center',
        },
        grid: { left: 50, right: 56, top: 48, bottom: 26 },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { lineStyle: { color: 'rgba(148,163,184,0.22)' } },
          axisLabel: { color: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' },
        },
        yAxis: [
          {
            type: 'value',
            name: 'UTIL %',
            nameGap: 14,
            min: 0,
            max: 100,
            nameTextStyle: { color: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' },
            splitLine: { lineStyle: { color: 'rgba(148,163,184,0.09)' } },
            axisLabel: { color: '#94A3B8', fontSize: 10, formatter: '{value}%' },
          },
          {
            type: 'value',
            name: 'TPS',
            nameGap: 14,
            min: 0,
            nameTextStyle: { color: '#F59E0B', fontSize: 10, fontFamily: 'JetBrains Mono' },
            splitLine: { show: false },
            axisLabel: { color: '#F59E0B', fontSize: 10 },
          },
        ],
        series: [
          {
            name: 'GPU %',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: history.map((h) => h.gpuUsagePct ?? 0),
            lineStyle: { color: '#00F0FF', width: 2.2 },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(0, 240, 255, 0.30)' },
                { offset: 1, color: 'rgba(0, 240, 255, 0.01)' },
              ]),
            },
          },
          {
            name: 'CPU %',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: history.map((h) => h.cpuUsagePct ?? 0),
            lineStyle: { color: '#8B5CF6', width: 2.2 },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(139, 92, 246, 0.28)' },
                { offset: 1, color: 'rgba(139, 92, 246, 0.01)' },
              ]),
            },
          },
          {
            name: 'Memory %',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: history.map((h) => h.memoryUsedPct ?? 0),
            lineStyle: { color: '#10B981', width: 1.6, type: 'dashed' },
          },
          {
            name: 'Payment TPS',
            type: 'line',
            yAxisIndex: 1,
            smooth: true,
            showSymbol: false,
            data: history.map((h) => h.liveTps),
            lineStyle: { color: '#F59E0B', width: 1.8 },
          },
        ],
      });
    }

    if (this.tpsChart) {
      this.tpsChart.setOption({
        backgroundColor: 'transparent',
        animationDuration: 240,
        tooltip: {
          trigger: 'axis',
          backgroundColor: '#0D121C',
          borderColor: 'rgba(0,240,255,0.35)',
          textStyle: { color: '#E6EDF7', fontFamily: 'JetBrains Mono' },
        },
        legend: {
          data: ['Throughput (TPS)', 'Error Rate (%)'],
          textStyle: { color: '#94A3B8', fontSize: 11 },
          top: 2,
          left: 'center',
        },
        grid: { left: 46, right: 44, top: 40, bottom: 26 },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { lineStyle: { color: 'rgba(148,163,184,0.2)' } },
          axisLabel: { color: '#64748B', fontSize: 10 },
        },
        yAxis: [
          {
            type: 'value',
            name: 'TPS',
            nameTextStyle: { color: '#64748B', fontSize: 10 },
            splitLine: { lineStyle: { color: 'rgba(148,163,184,0.08)' } },
            axisLabel: { color: '#94A3B8', fontSize: 10 },
          },
          {
            type: 'value',
            name: 'Err%',
            min: 0,
            max: 5,
            nameTextStyle: { color: '#64748B', fontSize: 10 },
            splitLine: { show: false },
            axisLabel: { color: '#EF4444', fontSize: 10 },
          },
        ],
        series: [
          {
            name: 'Throughput (TPS)',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: history.map((h) => h.liveTps),
            lineStyle: { color: '#00F0FF', width: 2 },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(0, 240, 255, 0.32)' },
                { offset: 1, color: 'rgba(0, 240, 255, 0.01)' },
              ]),
            },
          },
          {
            name: 'Error Rate (%)',
            type: 'line',
            yAxisIndex: 1,
            smooth: true,
            showSymbol: false,
            data: history.map((h) => h.errorRatePct),
            lineStyle: { color: '#EF4444', width: 2 },
          },
        ],
      });
    }

    if (this.heatmapChart) {
      const slice = history.slice(-8);
      const xLabels = slice.map((_, i) => `T-${slice.length - 1 - i}`);
      const buckets = ['p50', 'p95', 'p99'];
      const heatData: Array<[number, number, number]> = [];
      slice.forEach((snap, xi) => {
        heatData.push([xi, 0, Number(snap.p50LatencyMs.toFixed(1))]);
        heatData.push([xi, 1, Number(snap.p95LatencyMs.toFixed(1))]);
        heatData.push([xi, 2, Number(snap.p99LatencyMs.toFixed(1))]);
      });

      this.heatmapChart.setOption({
        backgroundColor: 'transparent',
        tooltip: {
          position: 'top',
          backgroundColor: '#0D121C',
          borderColor: 'rgba(124,58,237,0.45)',
          textStyle: { color: '#E6EDF7', fontFamily: 'JetBrains Mono' },
        },
        grid: { left: 38, right: 12, top: 14, bottom: 26 },
        xAxis: {
          type: 'category',
          data: xLabels,
          axisLabel: { color: '#64748B', fontSize: 10 },
          splitArea: { show: true, areaStyle: { color: ['rgba(15,23,42,0.2)', 'rgba(15,23,42,0.35)'] } },
        },
        yAxis: {
          type: 'category',
          data: buckets,
          axisLabel: { color: '#CBD5E1', fontSize: 11, fontFamily: 'JetBrains Mono' },
        },
        visualMap: {
          min: 5,
          max: 100,
          show: false,
          inRange: {
            color: ['#0F766E', '#10B981', '#F59E0B', '#EF4444'],
          },
        },
        series: [
          {
            name: 'Latency (ms)',
            type: 'heatmap',
            data: heatData,
            label: {
              show: true,
              color: '#F8FAFC',
              fontSize: 10,
              fontFamily: 'JetBrains Mono',
            },
          },
        ],
      });
    }

    if (this.gaugeChart) {
      this.gaugeChart.setOption(
        {
          backgroundColor: 'transparent',
          animation: true,
          animationDuration: 550,
          animationDurationUpdate: 720,
          animationEasingUpdate: 'cubicOut',
          series: [
            {
              id: 'redis-hit-gauge',
              type: 'gauge',
              center: ['25%', '48%'],
              radius: '56%',
              min: 40,
              max: 100,
              progress: {
                show: true,
                width: 7,
                itemStyle: { color: 'rgba(0, 240, 255, 0.22)' },
              },
              axisLine: {
                lineStyle: {
                  width: 7,
                  color: [
                    [0.45, '#EF4444'],
                    [0.78, '#F59E0B'],
                    [1, '#10B981'],
                  ],
                },
              },
              pointer: {
                itemStyle: { color: '#00F0FF', shadowColor: 'rgba(0,240,255,0.65)', shadowBlur: 8 },
                width: 3.5,
                length: '58%',
              },
              anchor: {
                show: true,
                showAbove: true,
                size: 7,
                itemStyle: { color: '#05070B', borderColor: '#00F0FF', borderWidth: 2 },
              },
              axisTick: { show: false },
              splitLine: { length: 6, lineStyle: { color: 'rgba(255,255,255,0.22)' } },
              axisLabel: { show: false },
              detail: {
                valueAnimation: true,
                formatter: (v: number) => `${v.toFixed(1)}%\nRedis Hit`,
                color: '#E6EDF7',
                fontSize: 11,
                lineHeight: 14,
                fontFamily: 'JetBrains Mono',
                offsetCenter: [0, '72%'],
              },
              data: [{ value: Number(latest.cacheHitRatePct.toFixed(1)) }],
            },
            {
              id: 'kafka-lag-gauge',
              type: 'gauge',
              center: ['75%', '48%'],
              radius: '56%',
              min: 0,
              max: 200,
              progress: {
                show: true,
                width: 7,
                itemStyle: { color: 'rgba(124, 58, 237, 0.25)' },
              },
              axisLine: {
                lineStyle: {
                  width: 7,
                  color: [
                    [0.25, '#10B981'],
                    [0.6, '#F59E0B'],
                    [1, '#EF4444'],
                  ],
                },
              },
              pointer: {
                itemStyle: { color: '#8B5CF6', shadowColor: 'rgba(139,92,246,0.65)', shadowBlur: 8 },
                width: 3.5,
                length: '58%',
              },
              anchor: {
                show: true,
                showAbove: true,
                size: 7,
                itemStyle: { color: '#05070B', borderColor: '#8B5CF6', borderWidth: 2 },
              },
              axisTick: { show: false },
              splitLine: { length: 6, lineStyle: { color: 'rgba(255,255,255,0.22)' } },
              axisLabel: { show: false },
              detail: {
                valueAnimation: true,
                formatter: (v: number) => `${Math.round(v)} msg\nKafka Lag`,
                color: '#E6EDF7',
                fontSize: 11,
                lineHeight: 14,
                fontFamily: 'JetBrains Mono',
                offsetCenter: [0, '72%'],
              },
              data: [{ value: Math.round(latest.kafkaLag) }],
            },
          ],
        },
        false,
      );
    }
  }

  resize(): void {
    this.gpuCpuChart?.resize();
    this.tpsChart?.resize();
    this.heatmapChart?.resize();
    this.gaugeChart?.resize();
  }

  dispose(): void {
    this.gpuCpuChart?.dispose();
    this.tpsChart?.dispose();
    this.heatmapChart?.dispose();
    this.gaugeChart?.dispose();
    this.gpuCpuChart = null;
    this.tpsChart = null;
    this.heatmapChart = null;
    this.gaugeChart = null;
  }
}
