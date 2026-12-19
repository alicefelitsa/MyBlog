import React from "react";
import { BarChart } from "@visactor/react-vchart";
import { initVChartSemiTheme } from "@visactor/vchart-semi-theme";

initVChartSemiTheme({ isWatchingMode: true });

export default function TrafficChart({ trend, metric, label }) {
  const values = trend.map(day => ({
    日期: day.Day.slice(5).replace("-", "/"),
    [label]: day[metric],
  }));
  return (
    <div className="traffic-chart" role="img" aria-label={label + " · 近 " + values.length + " 天"}>
      <BarChart
        height={264}
        width="100%"
        data={{ id: "traffic", values }}
        xField="日期"
        yField={label}
        axes={[
          { orient: "bottom", type: "band" },
          { orient: "left", type: "linear", min: 0, minRange: 1, tick: { noDecimals: true } },
        ]}
        tooltip={{ visible: true }}
        animation={false}
      />
    </div>
  );
}
