import type { Preview } from '@storybook/angular';

const preview: Preview = {
  parameters: {
    // The page background comes from src/styles.css, as in the application.
    backgrounds: { disabled: true },
  },
};

export default preview;
