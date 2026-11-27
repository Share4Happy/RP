import api from './api';

export interface GoogleSheetConfig {
    sheet_id: string | null;
    sheet_range: string | null;
}

export const settingsService = {
    // Get current Google Sheets config
    getGoogleSheetsConfig: async () => {
        const response = await api.get('/settings/google-sheets');
        return response.data;
    },

    // Update Google Sheets config
    updateGoogleSheetsConfig: async (config: Partial<GoogleSheetConfig>) => {
        const response = await api.post('/settings/google-sheets', config);
        return response.data;
    }
};
