import Chart from 'chart.js/auto';

// The existing Salary Pro UI uses the Chart global. Bundle Chart.js locally so
// dashboards remain available without a third-party CDN connection.
if (typeof window !== 'undefined') window.Chart = Chart;
