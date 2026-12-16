/** Offline Tailwind build for Salary Pro. Keep scans broad enough to include
 * utility classes created by the app's local JavaScript modules. */
module.exports = {
  content: ["./www/**/*.{html,js}", "./src/**/*.{js,ts}"],
  theme: { extend: {} },
  plugins: []
};
