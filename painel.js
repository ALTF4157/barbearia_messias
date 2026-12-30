(() => {
    const client = window.barberSupabase;
    const loginForm = document.querySelector("#login-form");
    const loginStatus = document.querySelector("#login-status");
    const dashboard = document.querySelector("#barber-dashboard");
    const dashboardStatus = document.querySelector("#dashboard-status");
    const appointmentList = document.querySelector("#appointment-list");
    const serviceList = document.querySelector("#service-list");

    function setMessage(element, message, type) {
        element.textContent = message;
        element.dataset.type = type || "info";
    }

    function formatDate(value) {
        return new Intl.DateTimeFormat("pt-BR", {
            dateStyle: "full",
            timeStyle: "short",
            timeZone: "America/Fortaleza"
        }).format(new Date(value));
    }

    function serviceName(appointment) {
        const service = appointment.services;
        return Array.isArray(service) ? service[0]?.name : service?.name;
    }

    function makeButton(label, action, id, style) {
        const button = document.createElement("button");
        button.className = `botao ${style}`;
        button.type = "button";
        button.dataset.action = action;
        button.dataset.id = id;
        button.textContent = label;
        return button;
    }

    async function loadAppointments() {
        const { data, error } = await client
            .from("appointments")
            .select("id, customer_name, customer_phone, starts_at, ends_at, status, services(name)")
            .in("status", ["pending", "confirmed"])
            .order("starts_at", { ascending: true });

        if (error) {
            throw new Error(`Não consegui carregar os agendamentos: ${error.message}`);
        }

        const appointments = (data || []).filter((item) =>
            item.status === "pending" || new Date(item.starts_at) >= new Date()
        );
        appointmentList.replaceChildren();

        if (appointments.length === 0) {
            const empty = document.createElement("p");
            empty.className = "painel-ajuda";
            empty.textContent = "Nenhum pedido pendente ou horário futuro.";
            appointmentList.append(empty);
            return;
        }

        for (const appointment of appointments) {
            const card = document.createElement("article");
            card.className = "painel-item";

            const details = document.createElement("div");
            details.className = "painel-item-detalhes";

            const title = document.createElement("h3");
            title.textContent = appointment.customer_name;
            details.append(title);

            const date = document.createElement("p");
            date.textContent = formatDate(appointment.starts_at);
            details.append(date);

            const service = document.createElement("p");
            service.textContent = `Serviço: ${serviceName(appointment) || "não informado"}`;
            details.append(service);

            const phone = document.createElement("a");
            phone.className = "link-dourado";
            phone.href = `https://wa.me/${appointment.customer_phone.replace(/\D/g, "")}`;
            phone.target = "_blank";
            phone.rel = "noopener noreferrer";
            phone.textContent = `WhatsApp: ${appointment.customer_phone}`;
            details.append(phone);

            const actions = document.createElement("div");
            actions.className = "painel-item-acoes";
            const status = document.createElement("span");
            status.className = `status-agendamento status-${appointment.status}`;
            status.textContent = appointment.status === "pending" ? "Pendente" : "Confirmado";
            actions.append(status);

            if (appointment.status === "pending") {
                actions.append(makeButton("Confirmar", "confirmed", appointment.id, "botao-dourado"));
                actions.append(makeButton("Recusar", "declined", appointment.id, "botao-contorno"));
            } else {
                actions.append(makeButton("Cancelar", "cancelled", appointment.id, "botao-contorno"));
            }

            card.append(details, actions);
            appointmentList.append(card);
        }
    }

    function createServiceEditor(service) {
        const form = document.createElement("form");
        form.className = "painel-item painel-servico-form";
        form.dataset.id = service.id;

        const heading = document.createElement("h3");
        heading.textContent = service.name;

        const durationLabel = document.createElement("label");
        durationLabel.className = "campo";
        durationLabel.textContent = "Duração (minutos)";
        const duration = document.createElement("input");
        duration.type = "number";
        duration.min = "10";
        duration.max = "480";
        duration.step = "5";
        duration.value = service.duration_minutes || "";
        duration.required = true;
        durationLabel.append(duration);

        const priceLabel = document.createElement("label");
        priceLabel.className = "campo";
        priceLabel.textContent = "Preço (opcional)";
        const price = document.createElement("input");
        price.type = "number";
        price.min = "0";
        price.step = "0.01";
        price.value = service.price_cents === null ? "" : (service.price_cents / 100).toFixed(2);
        priceLabel.append(price);

        const activeLabel = document.createElement("label");
        activeLabel.className = "campo campo-checkbox";
        const active = document.createElement("input");
        active.type = "checkbox";
        active.checked = service.is_active;
        activeLabel.append(active, document.createTextNode(" Disponível para agendamento"));

        const save = document.createElement("button");
        save.className = "botao botao-contorno";
        save.type = "submit";
        save.textContent = "Salvar serviço";

        form.append(heading, durationLabel, priceLabel, activeLabel, save);
        return form;
    }

    async function loadServices() {
        const { data, error } = await client
            .from("services")
            .select("id, name, duration_minutes, price_cents, is_active")
            .order("name");

        if (error) {
            throw new Error(`Não consegui carregar os serviços: ${error.message}`);
        }

        serviceList.replaceChildren();
        for (const service of data || []) {
            serviceList.append(createServiceEditor(service));
        }
    }

    async function refreshDashboard() {
        setMessage(dashboardStatus, "Atualizando agenda...", "info");
        try {
            await Promise.all([loadAppointments(), loadServices()]);
            setMessage(dashboardStatus, "Agenda atualizada.", "success");
        } catch (error) {
            setMessage(dashboardStatus, error.message, "error");
        }
    }

    async function openDashboard() {
        const { data, error } = await client
            .from("barber_access")
            .select("user_id")
            .maybeSingle();

        if (error) {
            throw new Error(`Não consegui verificar o acesso: ${error.message}`);
        }

        if (!data) {
            await client.auth.signOut();
            loginForm.hidden = false;
            dashboard.hidden = true;
            setMessage(loginStatus, "Esta conta ainda não foi autorizada pelo responsável pelo projeto.", "error");
            return;
        }

        loginForm.hidden = true;
        dashboard.hidden = false;
        await refreshDashboard();
    }

    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!client) {
            setMessage(loginStatus, "O painel ainda não foi conectado ao projeto Supabase.", "error");
            return;
        }

        setMessage(loginStatus, "Entrando...", "info");
        const { error } = await client.auth.signInWithPassword({
            email: document.querySelector("#login-email").value.trim(),
            password: document.querySelector("#login-password").value
        });

        if (error) {
            setMessage(loginStatus, `Não foi possível entrar: ${error.message}`, "error");
            return;
        }

        try {
            await openDashboard();
        } catch (error) {
            setMessage(loginStatus, error.message, "error");
        }
    });

    document.querySelector("#refresh-dashboard").addEventListener("click", refreshDashboard);

    document.querySelector("#logout-button").addEventListener("click", async () => {
        const { error } = await client.auth.signOut();
        if (error) {
            setMessage(dashboardStatus, `Não foi possível sair: ${error.message}`, "error");
            return;
        }
        dashboard.hidden = true;
        loginForm.hidden = false;
        loginForm.reset();
        setMessage(loginStatus, "Você saiu do painel.", "info");
    });

    appointmentList.addEventListener("click", async (event) => {
        const button = event.target.closest("button[data-action]");
        if (!button) {
            return;
        }

        button.disabled = true;
        const { error } = await client
            .from("appointments")
            .update({ status: button.dataset.action })
            .eq("id", button.dataset.id);

        if (error) {
            button.disabled = false;
            setMessage(dashboardStatus, `Não consegui atualizar o pedido: ${error.message}`, "error");
            return;
        }

        await refreshDashboard();
    });

    serviceList.addEventListener("submit", async (event) => {
        const form = event.target.closest("form[data-id]");
        if (!form) {
            return;
        }

        event.preventDefault();
        if (!form.reportValidity()) {
            return;
        }

        const [durationInput, priceInput, activeInput] = form.querySelectorAll("input");
        const duration = Number(durationInput.value);
        const price = priceInput.value === "" ? null : Math.round(Number(priceInput.value) * 100);
        const saveButton = form.querySelector('button[type="submit"]');
        saveButton.disabled = true;

        const { error } = await client
            .from("services")
            .update({
                duration_minutes: duration,
                price_cents: price,
                is_active: activeInput.checked
            })
            .eq("id", form.dataset.id);

        if (error) {
            saveButton.disabled = false;
            setMessage(dashboardStatus, `Não consegui salvar o serviço: ${error.message}`, "error");
            return;
        }

        setMessage(dashboardStatus, "Serviço salvo.", "success");
        await loadServices();
    });

    if (!client) {
        setMessage(loginStatus, "Configure a URL e a chave pública do Supabase para conectar o painel.", "info");
        return;
    }

    client.auth.getSession().then(({ data, error }) => {
        if (error) {
            setMessage(loginStatus, `Não consegui verificar sua sessão: ${error.message}`, "error");
            return;
        }
        if (data.session) {
            openDashboard().catch((openError) => {
                setMessage(loginStatus, openError.message, "error");
            });
        }
    });
})();
