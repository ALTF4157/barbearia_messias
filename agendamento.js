(() => {
    const form = document.querySelector("#booking-form");
    const serviceSelect = document.querySelector("#booking-service");
    const dateInput = document.querySelector("#booking-date");
    const timeSelect = document.querySelector("#booking-time");
    const nameInput = document.querySelector("#booking-name");
    const phoneInput = document.querySelector("#booking-phone");
    const submitButton = document.querySelector("#booking-submit");
    const status = document.querySelector("#booking-status");
    const client = window.barberSupabase;

    function setStatus(message, type) {
        status.textContent = message;
        status.dataset.type = type || "info";
    }

    function localDateValue(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }

    function resetTimeOptions(label) {
        timeSelect.replaceChildren(new Option(label, ""));
        timeSelect.disabled = true;
        submitButton.disabled = true;
    }

    function disableBookingFields(serviceLabel) {
        serviceSelect.replaceChildren(new Option(serviceLabel, ""));
        serviceSelect.disabled = true;
        dateInput.disabled = true;
        nameInput.disabled = true;
        phoneInput.disabled = true;
        resetTimeOptions("Indisponível");
    }

    async function loadServices() {
        const { data, error } = await client.rpc("get_public_services");
        if (error) {
            throw new Error(error.message);
        }

        serviceSelect.replaceChildren(new Option("Selecione um serviço", ""));
        for (const service of data || []) {
            const option = new Option(service.name, service.service_id);
            serviceSelect.add(option);
        }

        if (!data || data.length === 0) {
            disableBookingFields("Ainda em configuração");
            setStatus("O barbeiro ainda precisa cadastrar a duração dos serviços. Por enquanto, você pode agendar pelo WhatsApp.", "info");
            return;
        }

        serviceSelect.disabled = false;
        dateInput.disabled = false;
        dateInput.min = localDateValue(new Date());
        setStatus("Escolha o serviço e a data para ver os horários livres.");
    }

    async function loadSlots() {
        resetTimeOptions("Buscando horários...");
        if (!serviceSelect.value || !dateInput.value) {
            resetTimeOptions("Escolha o serviço e a data");
            return;
        }

        const { data, error } = await client.rpc("get_available_slots", {
            p_service_id: serviceSelect.value,
            p_date: dateInput.value
        });

        if (error) {
            resetTimeOptions("Não foi possível carregar");
            setStatus(`Não consegui buscar os horários: ${error.message}`, "error");
            return;
        }

        timeSelect.replaceChildren(new Option("Selecione um horário", ""));
        for (const item of data || []) {
            const value = item.slot_time.slice(0, 5);
            timeSelect.add(new Option(value, value));
        }

        timeSelect.disabled = !data || data.length === 0;
        submitButton.disabled = timeSelect.disabled;

        if (!data || data.length === 0) {
            resetTimeOptions("Nenhum horário livre nesta data");
            setStatus("Não há horários disponíveis nesta data. Tente outro dia.", "info");
        } else {
            setStatus("Escolha um horário livre. Seu pedido ficará pendente até a confirmação do barbeiro.");
        }
    }

    serviceSelect.addEventListener("change", loadSlots);
    dateInput.addEventListener("change", loadSlots);

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) {
            return;
        }

        submitButton.disabled = true;
        setStatus("Enviando seu pedido...", "info");
        const { error } = await client.rpc("create_appointment", {
            p_service_id: serviceSelect.value,
            p_customer_name: nameInput.value.trim(),
            p_customer_phone: phoneInput.value.trim(),
            p_date: dateInput.value,
            p_time: `${timeSelect.value}:00`
        });

        if (error) {
            if (error.code === "23P01") {
                setStatus("Esse horário acabou de ser ocupado. Escolha outro horário disponível.", "error");
                await loadSlots();
            } else {
                setStatus(`Não foi possível enviar o pedido: ${error.message}`, "error");
                submitButton.disabled = false;
            }
            return;
        }

        nameInput.value = "";
        phoneInput.value = "";
        setStatus("Pedido enviado! Ele está pendente e o barbeiro precisa confirmar seu horário.", "success");
        await loadSlots();
    });

    if (!client) {
        disableBookingFields("Ainda em configuração");
        setStatus("O site ainda precisa ser conectado ao projeto Supabase. Enquanto isso, agende pelo WhatsApp.", "info");
        return;
    }

    loadServices().catch((error) => {
        disableBookingFields("Não foi possível carregar");
        setStatus(`Não consegui carregar os serviços: ${error.message}`, "error");
    });
})();
