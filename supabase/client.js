(() => {
    const config = window.BARBEARIA_SUPABASE_CONFIG;
    const library = window.supabase;

    if (!config || !config.url || !config.publicKey || !library || !library.createClient) {
        window.barberSupabase = null;
        return;
    }

    window.barberSupabase = library.createClient(config.url, config.publicKey);
})();
